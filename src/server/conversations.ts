import "server-only";
import { z } from "zod";
import type { CallPurpose, Prisma } from "@/generated/prisma/client";
import { agentRuleSchema, checksSchema, runDeterministicChecks, type CheckOutcome } from "@/lib/evals/deterministic";
import { parseModelOutput, readOutputFormat, type ParsedOutput } from "@/lib/output/parse";
import { db } from "./db";
import { runChat, type UserParams } from "./llm";
import { renderAgentPrompt, type PromptSource } from "./prompt-render";

export const conversationSettingsSchema = z.object({
  /** "working" = file on disk; otherwise a PromptVersion id. */
  source: z.string().default("working"),
  modelRefId: z.string().nullable().default(null),
  maxTokens: z.number().int().positive().max(128_000).default(2048),
  temperature: z.number().min(0).max(2).nullable().default(null),
  effort: z.enum(["low", "medium", "high"]).nullable().default(null),
  disabledSectionKeys: z.array(z.string()).default([]),
  typing: z.boolean().default(true),
});

export type ConversationSettings = z.output<typeof conversationSettingsSchema>;

export function readSettings(value: unknown): ConversationSettings {
  const parsed = conversationSettingsSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : conversationSettingsSchema.parse({});
}

export type StoredParsed = ParsedOutput & { notice?: string; checks?: CheckOutcome[]; budgetWarning?: string };

type AgentOutputConfig = { outputFormat: unknown; rules: unknown };

/**
 * Turns a raw reply into bubbles and runs the agent's deterministic rules.
 * Also used when reading stored messages, so a format change applies to old replies.
 */
export function analyzeReply(raw: string, agent: AgentOutputConfig, extra: Pick<StoredParsed, "notice" | "budgetWarning"> = {}): StoredParsed {
  const parsedOutput = parseModelOutput(raw, readOutputFormat(agent.outputFormat));
  const rules = z.array(agentRuleSchema).safeParse(agent.rules);
  const checks = runDeterministicChecks(checksSchema.parse({}), {
    bubbles: parsedOutput.bubbles,
    knownPrices: [],
    agentRules: rules.success ? rules.data : [],
  });
  return { ...parsedOutput, checks, ...(extra.notice ? { notice: extra.notice } : {}), ...(extra.budgetWarning ? { budgetWarning: extra.budgetWarning } : {}) };
}

/** Re-reads a stored assistant reply with the agent's current format, keeping call notices. */
export function reanalyzeStored(raw: string, stored: unknown, agent: AgentOutputConfig): StoredParsed {
  const previous = (stored ?? {}) as StoredParsed;
  return analyzeReply(raw, agent, { notice: previous.notice, budgetWarning: previous.budgetWarning });
}

export type PathMessage = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  parsed: StoredParsed | null;
  createdAt: string;
  siblingIndex: number;
  siblingCount: number;
  prevSiblingId: string | null;
  nextSiblingId: string | null;
  renderedPromptId: string | null;
  llm: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    latencyMs: number;
    costUsd: number | null;
  } | null;
};

export type ConversationView = {
  id: string;
  title: string;
  settings: ConversationSettings;
  messages: PathMessage[];
};

type MessageRow = Prisma.MessageGetPayload<{ include: { llmCall: true } }>;

function deepestLeaf(start: MessageRow, children: Map<string | null, MessageRow[]>): MessageRow {
  let current = start;
  for (;;) {
    const kids = children.get(current.id);
    if (!kids || kids.length === 0) return current;
    current = kids[kids.length - 1];
  }
}

export async function getConversationView(conversationId: string): Promise<ConversationView> {
  const conversation = await db.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: { agent: { select: { outputFormat: true, rules: true } } },
  });
  const rows = await db.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    include: { llmCall: true },
  });
  const byId = new Map(rows.map((m) => [m.id, m]));
  const children = new Map<string | null, MessageRow[]>();
  for (const m of rows) children.set(m.parentId, [...(children.get(m.parentId) ?? []), m]);

  const path: MessageRow[] = [];
  let cursor = conversation.activeLeafId ? byId.get(conversation.activeLeafId) : undefined;
  while (cursor) {
    path.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }

  return {
    id: conversation.id,
    title: conversation.title,
    settings: readSettings(conversation.settings),
    messages: path.map((m) => {
      const siblings = children.get(m.parentId) ?? [m];
      const index = siblings.findIndex((s) => s.id === m.id);
      const call = m.llmCall;
      return {
        id: m.id,
        role: m.role,
        content: m.content,
        parsed: m.role === "ASSISTANT" ? reanalyzeStored(m.content, m.parsed, conversation.agent) : null,
        createdAt: m.createdAt.toISOString(),
        siblingIndex: index,
        siblingCount: siblings.length,
        prevSiblingId: siblings[index - 1]?.id ?? null,
        nextSiblingId: siblings[index + 1]?.id ?? null,
        renderedPromptId: m.renderedPromptId,
        llm: call
          ? {
              model: call.modelId,
              inputTokens: call.inputTokens,
              outputTokens: call.outputTokens,
              cacheReadTokens: call.cacheReadTokens,
              cacheWriteTokens: call.cacheWriteTokens,
              latencyMs: call.latencyMs,
              costUsd: call.costUsd === null ? null : Number(call.costUsd),
            }
          : null,
      };
    }),
  };
}

/** Messages from the root down to (and including) `messageId`. */
async function pathTo(messageId: string) {
  const target = await db.message.findUniqueOrThrow({ where: { id: messageId } });
  const rows = await db.message.findMany({ where: { conversationId: target.conversationId } });
  const byId = new Map(rows.map((m) => [m.id, m]));
  const path = [];
  let cursor: (typeof rows)[number] | undefined = byId.get(messageId);
  while (cursor) {
    path.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return path;
}

export function promptSourceFrom(settings: ConversationSettings): PromptSource {
  return settings.source === "working" ? { type: "working" } : { type: "version", versionId: settings.source };
}

export type GenerateOptions = {
  purpose?: CallPurpose;
  /** Overrides the conversation settings for this call (comparator, evaluations). */
  settings?: ConversationSettings;
};

/**
 * Generates the assistant reply for a user message using the conversation's
 * prompt, model and parameters, and stores it as a child of that message.
 */
export async function generateReply(userMessageId: string, options: GenerateOptions = {}) {
  const userMessage = await db.message.findUniqueOrThrow({
    where: { id: userMessageId },
    include: { conversation: { include: { agent: true } } },
  });
  const { conversation } = userMessage;
  const settings = options.settings ?? readSettings(conversation.settings);
  if (!settings.modelRefId) throw new Error("Elige un modelo en el panel de configuración.");

  const history = await pathTo(userMessageId);
  const rendered = await renderAgentPrompt(conversation.agentId, promptSourceFrom(settings), settings.disabledSectionKeys);
  const params: UserParams = { maxTokens: settings.maxTokens, temperature: settings.temperature, effort: settings.effort };

  const output = await runChat({
    modelRefId: settings.modelRefId,
    system: rendered.content,
    messages: history.map((m) => ({ role: m.role === "USER" ? "user" : "assistant", content: m.content })),
    params,
    purpose: options.purpose ?? "PLAYGROUND",
    agentId: conversation.agentId,
  });

  const parsed = analyzeReply(output.result.text, conversation.agent, {
    notice: output.result.notice,
    budgetWarning: output.budgetWarning,
  });

  const reply = await db.message.create({
    data: {
      conversationId: conversation.id,
      parentId: userMessageId,
      role: "ASSISTANT",
      content: output.result.text,
      parsed: parsed as unknown as Prisma.InputJsonValue,
      llmCallId: output.llmCallId,
      renderedPromptId: rendered.renderedPromptId,
    },
  });
  await db.conversation.update({ where: { id: conversation.id }, data: { activeLeafId: reply.id } });
  return reply;
}

export async function addUserMessage(conversationId: string, content: string, parentId: string | null) {
  const message = await db.message.create({ data: { conversationId, parentId, role: "USER", content } });
  const conversation = await db.conversation.findUniqueOrThrow({ where: { id: conversationId } });
  await db.conversation.update({
    where: { id: conversationId },
    data: {
      activeLeafId: message.id,
      ...(conversation.title ? {} : { title: content.slice(0, 60) }),
    },
  });
  return message;
}

/** Shows another branch: the active leaf becomes the newest descendant of `messageId`. */
export async function switchToBranch(conversationId: string, messageId: string) {
  const rows = await db.message.findMany({ where: { conversationId }, orderBy: { createdAt: "asc" }, include: { llmCall: true } });
  const children = new Map<string | null, MessageRow[]>();
  for (const m of rows) children.set(m.parentId, [...(children.get(m.parentId) ?? []), m]);
  const start = rows.find((m) => m.id === messageId);
  if (!start) throw new Error("El mensaje no existe.");
  await db.conversation.update({ where: { id: conversationId }, data: { activeLeafId: deepestLeaf(start, children).id } });
}

export async function listConversations(agentId: string) {
  return db.conversation.findMany({
    where: { agentId, kind: "PLAYGROUND" },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, title: true, updatedAt: true, _count: { select: { messages: true } } },
  });
}

/** Conversation turns up to a user message, in the shape stored by test cases. */
export async function transcriptUpTo(messageId: string) {
  const path = await pathTo(messageId);
  return path.map((m) => ({ role: m.role === "USER" ? ("user" as const) : ("assistant" as const), content: m.content }));
}
