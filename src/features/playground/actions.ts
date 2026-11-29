"use server";

import { z } from "zod";
import { safeAction } from "@/server/action";
import {
  addUserMessage,
  conversationSettingsSchema,
  generateReply,
  getConversationView,
  switchToBranch,
  transcriptUpTo,
} from "@/server/conversations";
import { db } from "@/server/db";

const id = z.string().min(1);
const text = z.string().trim().min(1, "Escribe un mensaje.").max(20_000);

export async function createConversationAction(input: { agentId: string; settings: unknown }) {
  return safeAction(async () => {
    const data = z.object({ agentId: id, settings: conversationSettingsSchema }).parse(input);
    const conversation = await db.conversation.create({
      data: { agentId: data.agentId, kind: "PLAYGROUND", settings: data.settings },
    });
    return getConversationView(conversation.id);
  });
}

export async function updateConversationSettingsAction(input: { conversationId: string; settings: unknown }) {
  return safeAction(async () => {
    const data = z.object({ conversationId: id, settings: conversationSettingsSchema }).parse(input);
    await db.conversation.update({ where: { id: data.conversationId }, data: { settings: data.settings } });
    return null;
  });
}

/** Adds a user message after the active leaf and generates the reply. */
export async function sendMessageAction(input: { conversationId: string; content: string }) {
  return safeAction(async () => {
    const data = z.object({ conversationId: id, content: text }).parse(input);
    const conversation = await db.conversation.findUniqueOrThrow({ where: { id: data.conversationId } });
    const message = await addUserMessage(conversation.id, data.content, conversation.activeLeafId);
    try {
      await generateReply(message.id);
    } catch (error) {
      // Keep the user message visible; the error is reported and the reply can be regenerated.
      return { view: await getConversationView(conversation.id), error: error instanceof Error ? error.message : "Error al generar." };
    }
    return { view: await getConversationView(conversation.id), error: null };
  });
}

/** Edits a user message by creating a sibling branch, then generates a new reply. */
export async function editMessageAction(input: { messageId: string; content: string }) {
  return safeAction(async () => {
    const data = z.object({ messageId: id, content: text }).parse(input);
    const original = await db.message.findUniqueOrThrow({ where: { id: data.messageId } });
    if (original.role !== "USER") throw new Error("Solo se pueden editar mensajes del cliente.");
    const message = await addUserMessage(original.conversationId, data.content, original.parentId);
    try {
      await generateReply(message.id);
    } catch (error) {
      return { view: await getConversationView(original.conversationId), error: error instanceof Error ? error.message : "Error al generar." };
    }
    return { view: await getConversationView(original.conversationId), error: null };
  });
}

/** Generates another reply for the same user turn (a sibling branch). */
export async function regenerateAction(input: { messageId: string }) {
  return safeAction(async () => {
    const data = z.object({ messageId: id }).parse(input);
    const message = await db.message.findUniqueOrThrow({ where: { id: data.messageId } });
    const userMessageId = message.role === "USER" ? message.id : message.parentId;
    if (!userMessageId) throw new Error("No hay un mensaje del cliente para responder.");
    try {
      await generateReply(userMessageId);
    } catch (error) {
      return { view: await getConversationView(message.conversationId), error: error instanceof Error ? error.message : "Error al generar." };
    }
    return { view: await getConversationView(message.conversationId), error: null };
  });
}

export async function switchBranchAction(input: { conversationId: string; messageId: string }) {
  return safeAction(async () => {
    const data = z.object({ conversationId: id, messageId: id }).parse(input);
    await switchToBranch(data.conversationId, data.messageId);
    return getConversationView(data.conversationId);
  });
}

export async function loadConversationAction(conversationId: string) {
  return safeAction(async () => getConversationView(id.parse(conversationId)));
}

export async function renameConversationAction(input: { conversationId: string; title: string }) {
  return safeAction(async () => {
    const data = z.object({ conversationId: id, title: z.string().trim().max(120) }).parse(input);
    await db.conversation.update({ where: { id: data.conversationId }, data: { title: data.title } });
    return null;
  });
}

export async function deleteConversationAction(conversationId: string) {
  return safeAction(async () => {
    await db.conversation.delete({ where: { id: id.parse(conversationId) } });
    return null;
  });
}

export async function getRenderedPromptAction(renderedPromptId: string) {
  return safeAction(async () => {
    const rendered = await db.renderedPrompt.findUniqueOrThrow({
      where: { id: id.parse(renderedPromptId) },
      include: { promptVersion: { select: { number: true } } },
    });
    return {
      content: rendered.content,
      versionNumber: rendered.promptVersion?.number ?? null,
      disabledSectionKeys: rendered.disabledSectionKeys,
      missingVariables: rendered.missingVariables,
      variables: rendered.variables as Record<string, string>,
    };
  });
}

/** Stores the conversation up to a customer turn as a regression test case. */
export async function saveAsTestCaseAction(input: { messageId: string; name: string; expectedBehavior: string }) {
  return safeAction(async () => {
    const data = z
      .object({
        messageId: id,
        name: z.string().trim().min(1, "Ponle un nombre al caso.").max(160),
        expectedBehavior: z.string().trim().max(4000),
      })
      .parse(input);
    const message = await db.message.findUniqueOrThrow({ where: { id: data.messageId }, include: { conversation: true } });
    const userMessageId = message.role === "USER" ? message.id : message.parentId;
    if (!userMessageId) throw new Error("No hay un mensaje del cliente en este punto.");
    const transcript = await transcriptUpTo(userMessageId);
    const testCase = await db.testCase.create({
      data: {
        agentId: message.conversation.agentId,
        name: data.name,
        expectedBehavior: data.expectedBehavior,
        messages: transcript,
        sourceConversationId: message.conversationId,
        checks: {},
      },
    });
    return { id: testCase.id, turns: transcript.length };
  });
}
