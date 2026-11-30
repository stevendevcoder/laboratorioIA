import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { approxTokens } from "@/lib/prompts/tokens";
import { analyzeReply, conversationSettingsSchema, getConversationView, promptSourceFrom, reanalyzeStored, type StoredParsed } from "./conversations";
import { db } from "./db";
import { checkBudget, estimateCallCost, runChat, type UserParams } from "./llm";
import { isWorkingSource, loadTemplate, renderAgentPrompt } from "./prompt-render";

export const MIN_SCENARIOS = 2;
export const MAX_SCENARIOS = 4;
export const MAX_REPLAY_TURNS = 40;
const LABELS = ["A", "B", "C", "D"];
/** Output tokens assumed for a turn when the source chat has no reply to measure. */
const FALLBACK_OUTPUT_TOKENS = 400;

export const scenarioSchema = conversationSettingsSchema
  .pick({ source: true, maxTokens: true, temperature: true, effort: true, disabledSectionKeys: true })
  .extend({ modelRefId: z.string().min(1, "Elige un modelo en cada escenario.") });

export type Scenario = z.output<typeof scenarioSchema>;

export const replayInputSchema = z.object({
  agentId: z.string().min(1),
  conversationId: z.string().min(1, "Elige una conversación."),
  scenarios: z
    .array(scenarioSchema)
    .min(MIN_SCENARIOS, `Agrega al menos ${MIN_SCENARIOS} escenarios.`)
    .max(MAX_SCENARIOS, `Máximo ${MAX_SCENARIOS} escenarios.`),
  /** Replays only the first N customer turns (null = all). */
  turnLimit: z.number().int().positive().max(MAX_REPLAY_TURNS).nullable().default(null),
  blind: z.boolean().default(false),
  title: z.string().trim().max(120).default(""),
});

export type ReplayInput = z.input<typeof replayInputSchema>;

/** Customer turn of a REPLAY comparison and the reply it got in the source chat. */
export type ReplayTurn = { user: string; original: string | null };

const replayTurnsSchema = z.array(z.object({ user: z.string(), original: z.string().nullable() }));

/** Customer turns along the active branch of a playground chat. */
export async function replayTurnsFrom(conversationId: string): Promise<ReplayTurn[]> {
  const view = await getConversationView(conversationId);
  const turns: ReplayTurn[] = [];
  view.messages.forEach((m, i) => {
    if (m.role !== "USER") return;
    const next = view.messages[i + 1];
    turns.push({ user: m.content, original: next?.role === "ASSISTANT" ? next.content : null });
  });
  return turns;
}

async function loadTurns(agentId: string, conversationId: string, turnLimit: number | null) {
  const conversation = await db.conversation.findFirst({ where: { id: conversationId, agentId } });
  if (!conversation) throw new Error("La conversación no existe o es de otro agente.");
  const all = await replayTurnsFrom(conversationId);
  if (all.length === 0) throw new Error("La conversación no tiene mensajes del cliente.");
  const turns = all.slice(0, Math.min(turnLimit ?? MAX_REPLAY_TURNS, MAX_REPLAY_TURNS));
  return { conversation, turns, truncated: all.length > turns.length, total: all.length };
}

async function assertScenarioModels(scenarios: Scenario[]) {
  const models = await db.model.findMany({
    where: { id: { in: scenarios.map((s) => s.modelRefId) } },
    include: { provider: true, prices: true },
  });
  const byId = new Map(models.map((m) => [m.id, m]));
  for (const s of scenarios) {
    const model = byId.get(s.modelRefId);
    if (!model) throw new Error("Uno de los modelos elegidos ya no existe.");
    if (!model.active || !model.provider.enabled) throw new Error(`${model.displayName} está desactivado en Ajustes.`);
    if (model.provider.kind !== "OLLAMA" && !model.provider.apiKeyEncrypted) {
      throw new Error(`Falta la API key de ${model.provider.name} (modelo ${model.displayName}). Configúrala en Ajustes.`);
    }
  }
  return byId;
}

export type ScenarioEstimate = { modelRefId: string; inputTokens: number; outputTokens: number; costUsd: number | null };

/**
 * Approximate cost of replaying the chat with each scenario: every turn resends the
 * system prompt plus the history. Caching is ignored, so real costs are usually lower.
 */
export async function estimateReplay(raw: ReplayInput) {
  const input = replayInputSchema.parse(raw);
  const { turns, truncated, total } = await loadTurns(input.agentId, input.conversationId, input.turnLimit);
  const models = await assertScenarioModels(input.scenarios);

  const systemTokens = new Map<string, number>();
  for (const s of input.scenarios) {
    if (systemTokens.has(s.source)) continue;
    const { template } = await loadTemplate(input.agentId, promptSourceFrom(conversationSettingsSchema.parse(s)));
    systemTokens.set(s.source, approxTokens(template));
  }

  const estimates: ScenarioEstimate[] = input.scenarios.map((s) => {
    const model = models.get(s.modelRefId)!;
    const system = systemTokens.get(s.source) ?? 0;
    let history = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let costUsd: number | null = 0;
    for (const turn of turns) {
      const user = approxTokens(turn.user);
      const output = Math.min(turn.original ? approxTokens(turn.original) : FALLBACK_OUTPUT_TOKENS, s.maxTokens);
      const callInput = system + history + user;
      const cost = estimateCallCost(model.prices, callInput, output);
      costUsd = cost === null || costUsd === null ? null : costUsd + cost;
      inputTokens += callInput;
      outputTokens += output;
      history += user + output;
    }
    return { modelRefId: s.modelRefId, inputTokens, outputTokens, costUsd };
  });

  return { turns: turns.length, totalTurns: total, truncated, estimates };
}

export async function createReplayComparison(raw: ReplayInput): Promise<string> {
  const input = replayInputSchema.parse(raw);
  const { conversation, turns } = await loadTurns(input.agentId, input.conversationId, input.turnLimit);
  const models = await assertScenarioModels(input.scenarios);
  for (const s of input.scenarios) await checkBudget(models.get(s.modelRefId)!.provider);

  const comparison = await db.comparison.create({
    data: {
      agentId: input.agentId,
      mode: "REPLAY",
      title: input.title || conversation.title || "Comparación",
      sourceConversationId: conversation.id,
      history: turns as unknown as Prisma.InputJsonValue,
      blind: input.blind,
      entries: {
        create: input.scenarios.map((s, i) => ({
          label: LABELS[i],
          position: i,
          modelRefId: s.modelRefId,
          promptVersionId: isWorkingSource(s.source) ? null : s.source,
          params: s as unknown as Prisma.InputJsonValue,
        })),
      },
    },
    select: { id: true },
  });
  return comparison.id;
}

// Comparisons running in this server process. A RUNNING row missing from here was
// interrupted (e.g. the server restarted) and can be resumed.
const globalRuns = globalThis as unknown as { __labComparisonRuns?: Set<string> };
const running = (globalRuns.__labComparisonRuns ??= new Set<string>());

export function isRunning(comparisonId: string) {
  return running.has(comparisonId);
}

type EntryRow = Prisma.ComparisonEntryGetPayload<{ include: { turns: true } }>;
type AgentRow = { id: string; outputFormat: unknown; rules: unknown };

async function runEntry(entry: EntryRow, turns: ReplayTurn[], agent: AgentRow) {
  const scenario = scenarioSchema.parse(entry.params);
  const settings = conversationSettingsSchema.parse(scenario);
  const done = [...entry.turns].filter((t) => !t.error).sort((a, b) => a.index - b.index);
  if (done.length >= turns.length) {
    await db.comparisonEntry.update({ where: { id: entry.id }, data: { status: "COMPLETED", error: null } });
    return true;
  }
  await db.comparisonEntry.update({ where: { id: entry.id }, data: { status: "RUNNING", error: null } });
  // A previously failed turn is retried.
  await db.comparisonTurn.deleteMany({ where: { entryId: entry.id, index: { gte: done.length } } });

  // One rendering per entry keeps every turn on the same prompt.
  let rendered;
  try {
    rendered = await renderAgentPrompt(agent.id, promptSourceFrom(settings), settings.disabledSectionKeys);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo preparar el prompt.";
    await db.comparisonEntry.update({ where: { id: entry.id }, data: { status: "FAILED", error: message } });
    return false;
  }

  const history: { role: "user" | "assistant"; content: string }[] = [];
  done.forEach((t) => {
    history.push({ role: "user", content: t.userMessage }, { role: "assistant", content: t.responseText });
  });
  const params: UserParams = { maxTokens: settings.maxTokens, temperature: settings.temperature, effort: settings.effort };

  for (let index = done.length; index < turns.length; index++) {
    const user = turns[index].user;
    history.push({ role: "user", content: user });
    try {
      const output = await runChat({
        modelRefId: entry.modelRefId,
        system: rendered.content,
        messages: history,
        params,
        purpose: "COMPARISON",
        agentId: agent.id,
      });
      const parsed = analyzeReply(output.result.text, agent, { notice: output.result.notice, budgetWarning: output.budgetWarning });
      await db.comparisonTurn.create({
        data: {
          entryId: entry.id,
          index,
          userMessage: user,
          responseText: output.result.text,
          parsed: parsed as unknown as Prisma.InputJsonValue,
          llmCallId: output.llmCallId,
          renderedPromptId: rendered.renderedPromptId,
        },
      });
      history.push({ role: "assistant", content: output.result.text });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Error al generar.";
      await db.comparisonTurn.create({ data: { entryId: entry.id, index, userMessage: user, error: message } });
      await db.comparisonEntry.update({ where: { id: entry.id }, data: { status: "FAILED", error: message } });
      return false;
    }
  }
  await db.comparisonEntry.update({ where: { id: entry.id }, data: { status: "COMPLETED" } });
  return true;
}

/** Runs (or resumes) every entry in parallel; each entry replays the turns in order. */
export async function runComparison(comparisonId: string) {
  if (running.has(comparisonId)) return;
  running.add(comparisonId);
  try {
    const comparison = await db.comparison.findUniqueOrThrow({
      where: { id: comparisonId },
      include: { agent: { select: { id: true, outputFormat: true, rules: true } }, entries: { include: { turns: true } } },
    });
    const turns = replayTurnsSchema.parse(comparison.history);
    await db.comparison.update({ where: { id: comparisonId }, data: { status: "RUNNING" } });
    const results = await Promise.all(comparison.entries.map((entry) => runEntry(entry, turns, comparison.agent)));
    await db.comparison.update({
      where: { id: comparisonId },
      data: { status: results.some(Boolean) ? "COMPLETED" : "FAILED" },
    });
  } catch (error) {
    console.error(error);
    await db.comparison.update({ where: { id: comparisonId }, data: { status: "FAILED" } }).catch(() => undefined);
  } finally {
    running.delete(comparisonId);
  }
}

// ─── Views ───────────────────────────────────────────────────────────────────

export type ComparisonTurnView = {
  index: number;
  content: string;
  parsed: StoredParsed | null;
  error: string | null;
  renderedPromptId: string | null;
  llm: { model: string; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; latencyMs: number; costUsd: number | null } | null;
};

export type ComparisonEntryView = {
  id: string;
  label: string;
  modelRefId: string;
  modelName: string;
  providerKind: string;
  sourceLabel: string;
  params: Scenario;
  status: string;
  error: string | null;
  turns: ComparisonTurnView[];
  totals: {
    costUsd: number;
    unpriced: boolean;
    inputTokens: number;
    outputTokens: number;
    avgLatencyMs: number | null;
    failedChecks: number;
    formatErrors: number;
  };
};

export type ComparisonView = {
  id: string;
  title: string;
  status: string;
  interrupted: boolean;
  blind: boolean;
  createdAt: string;
  sourceConversationId: string | null;
  turns: { user: string; original: StoredParsed | null; originalText: string | null }[];
  entries: ComparisonEntryView[];
  vote: { entryId: string; note: string } | null;
};

function sourceLabel(
  version: { number: number; variant: { name: string } } | null | undefined,
  source: string,
  variantNames: Map<string, string>,
) {
  if (isWorkingSource(source)) {
    const name = source.startsWith("working:") ? variantNames.get(source.slice("working:".length)) : undefined;
    return name ? `${name} · copia de trabajo` : "Copia de trabajo";
  }
  return version ? `${version.variant.name} · v${version.number}` : "Versión eliminada";
}

export async function getComparisonView(comparisonId: string): Promise<ComparisonView> {
  const comparison = await db.comparison.findUniqueOrThrow({
    where: { id: comparisonId },
    include: {
      agent: { select: { outputFormat: true, rules: true, variants: { select: { id: true, name: true } } } },
      entries: {
        orderBy: { position: "asc" },
        include: {
          turns: { orderBy: { index: "asc" } },
          promptVersion: { select: { number: true, variant: { select: { name: true } } } },
        },
      },
      votes: true,
    },
  });
  const turns = replayTurnsSchema.parse(comparison.history);
  const callIds = comparison.entries.flatMap((e) => e.turns.map((t) => t.llmCallId)).filter((x): x is string => !!x);
  const modelIds = comparison.entries.map((e) => e.modelRefId);
  const [calls, models] = await Promise.all([
    db.llmCall.findMany({ where: { id: { in: callIds } } }),
    db.model.findMany({ where: { id: { in: modelIds } }, include: { provider: { select: { kind: true } } } }),
  ]);
  const callById = new Map(calls.map((c) => [c.id, c]));
  const modelById = new Map(models.map((m) => [m.id, m]));
  const variantNames = new Map(comparison.agent.variants.map((v) => [v.id, v.name]));

  const entries: ComparisonEntryView[] = comparison.entries.map((entry) => {
    const params = scenarioSchema.parse(entry.params);
    const model = modelById.get(entry.modelRefId);
    const turnViews: ComparisonTurnView[] = entry.turns.map((t) => {
      const call = t.llmCallId ? callById.get(t.llmCallId) : undefined;
      return {
        index: t.index,
        content: t.responseText,
        parsed: t.error ? null : reanalyzeStored(t.responseText, t.parsed, comparison.agent),
        error: t.error,
        renderedPromptId: t.renderedPromptId,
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
    });
    const priced = turnViews.filter((t) => t.llm);
    return {
      id: entry.id,
      label: entry.label,
      modelRefId: entry.modelRefId,
      modelName: model?.displayName ?? "Modelo eliminado",
      providerKind: model?.provider.kind ?? "",
      sourceLabel: sourceLabel(entry.promptVersion, params.source, variantNames),
      params,
      status: entry.status,
      error: entry.error,
      turns: turnViews,
      totals: {
        costUsd: priced.reduce((sum, t) => sum + (t.llm!.costUsd ?? 0), 0),
        unpriced: priced.some((t) => t.llm!.costUsd === null),
        inputTokens: priced.reduce((sum, t) => sum + t.llm!.inputTokens + t.llm!.cacheReadTokens + t.llm!.cacheWriteTokens, 0),
        outputTokens: priced.reduce((sum, t) => sum + t.llm!.outputTokens, 0),
        avgLatencyMs: priced.length ? priced.reduce((sum, t) => sum + t.llm!.latencyMs, 0) / priced.length : null,
        failedChecks: turnViews.reduce((sum, t) => sum + (t.parsed?.checks?.filter((c) => !c.passed).length ?? 0), 0),
        formatErrors: turnViews.filter((t) => t.parsed?.error).length,
      },
    };
  });

  const vote = comparison.votes[0];
  return {
    id: comparison.id,
    title: comparison.title,
    status: comparison.status,
    interrupted: comparison.status === "RUNNING" && !running.has(comparison.id),
    blind: comparison.blind,
    createdAt: comparison.createdAt.toISOString(),
    sourceConversationId: comparison.sourceConversationId,
    turns: turns.map((t) => ({
      user: t.user,
      originalText: t.original,
      original: t.original === null ? null : reanalyzeStored(t.original, null, comparison.agent),
    })),
    entries,
    vote: vote ? { entryId: vote.entryId, note: vote.note } : null,
  };
}

export async function listComparisons(agentId: string) {
  const rows = await db.comparison.findMany({
    where: { agentId },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      entries: { orderBy: { position: "asc" }, select: { id: true, label: true, modelRefId: true } },
      votes: { select: { entryId: true } },
    },
  });
  const models = await db.model.findMany({
    where: { id: { in: [...new Set(rows.flatMap((r) => r.entries.map((e) => e.modelRefId)))] } },
    select: { id: true, displayName: true },
  });
  const name = new Map(models.map((m) => [m.id, m.displayName]));
  return rows.map((r) => {
    const winner = r.entries.find((e) => e.id === r.votes[0]?.entryId);
    return {
      id: r.id,
      title: r.title,
      status: r.status,
      interrupted: r.status === "RUNNING" && !running.has(r.id),
      createdAt: r.createdAt.toISOString(),
      turns: Array.isArray(r.history) ? r.history.length : 0,
      models: r.entries.map((e) => name.get(e.modelRefId) ?? "Modelo eliminado"),
      winner: winner ? (name.get(winner.modelRefId) ?? winner.label) : null,
    };
  });
}

export type RankingRow = {
  modelRefId: string;
  modelName: string;
  comparisons: number;
  wins: number;
  avgCostPerTurnUsd: number | null;
  avgLatencyMs: number | null;
  failedChecksPerTurn: number;
};

/** Votes, cost and latency per model across the agent's finished comparisons. */
export async function modelRanking(agentId: string): Promise<RankingRow[]> {
  const comparisons = await db.comparison.findMany({
    where: { agentId, mode: "REPLAY" },
    include: { votes: true, entries: { include: { turns: true } } },
  });
  const callIds = comparisons.flatMap((c) => c.entries.flatMap((e) => e.turns.map((t) => t.llmCallId))).filter((x): x is string => !!x);
  const calls = new Map((await db.llmCall.findMany({ where: { id: { in: callIds } } })).map((c) => [c.id, c]));

  const stats = new Map<string, { comparisons: number; wins: number; cost: number; priced: number; latency: number; calls: number; failed: number; turns: number }>();
  for (const comparison of comparisons) {
    const winner = comparison.votes[0]?.entryId;
    for (const entry of comparison.entries) {
      const s = stats.get(entry.modelRefId) ?? { comparisons: 0, wins: 0, cost: 0, priced: 0, latency: 0, calls: 0, failed: 0, turns: 0 };
      s.comparisons += 1;
      if (entry.id === winner) s.wins += 1;
      for (const turn of entry.turns) {
        const call = turn.llmCallId ? calls.get(turn.llmCallId) : undefined;
        if (!call) continue;
        s.calls += 1;
        s.latency += call.latencyMs;
        if (call.costUsd !== null) {
          s.cost += Number(call.costUsd);
          s.priced += 1;
        }
        const checks = (turn.parsed as StoredParsed | null)?.checks ?? [];
        s.failed += checks.filter((c) => !c.passed).length;
        s.turns += 1;
      }
      stats.set(entry.modelRefId, s);
    }
  }
  const models = await db.model.findMany({ where: { id: { in: [...stats.keys()] } }, select: { id: true, displayName: true } });
  const name = new Map(models.map((m) => [m.id, m.displayName]));
  return [...stats.entries()]
    .map(([modelRefId, s]) => ({
      modelRefId,
      modelName: name.get(modelRefId) ?? "Modelo eliminado",
      comparisons: s.comparisons,
      wins: s.wins,
      avgCostPerTurnUsd: s.priced ? s.cost / s.priced : null,
      avgLatencyMs: s.calls ? s.latency / s.calls : null,
      failedChecksPerTurn: s.turns ? s.failed / s.turns : 0,
    }))
    .sort((a, b) => b.wins - a.wins || (a.avgCostPerTurnUsd ?? Infinity) - (b.avgCostPerTurnUsd ?? Infinity));
}

export async function voteComparison(comparisonId: string, entryId: string, note: string) {
  const entry = await db.comparisonEntry.findFirst({ where: { id: entryId, comparisonId } });
  if (!entry) throw new Error("El escenario no pertenece a esta comparación.");
  await db.vote.upsert({
    where: { comparisonId },
    create: { comparisonId, entryId, note },
    update: { entryId, note },
  });
}
