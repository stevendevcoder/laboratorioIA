"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { KNOWLEDGE_KINDS, knowledgeDataSchemas, type KnowledgeKind } from "@/lib/knowledge/schema";
import { BUILTIN_VARIABLE_NAMES } from "@/lib/knowledge/variables";
import { isValidVariableName } from "@/lib/prompts/variables";
import { safeAction } from "@/server/action";
import { db } from "@/server/db";

const id = z.string().min(1);

export async function saveKnowledgeItemAction(input: {
  agentId: string;
  itemId?: string | null;
  kind: KnowledgeKind;
  data: unknown;
}) {
  return safeAction(async () => {
    const { agentId, itemId, kind } = z
      .object({ agentId: id, itemId: z.string().nullish(), kind: z.enum(KNOWLEDGE_KINDS) })
      .parse(input);
    const data = knowledgeDataSchemas[kind].parse(input.data);
    if (itemId) {
      await db.knowledgeItem.update({ where: { id: itemId, agentId }, data: { data } });
    } else {
      const last = await db.knowledgeItem.findFirst({ where: { agentId, kind }, orderBy: { position: "desc" } });
      await db.knowledgeItem.create({ data: { agentId, kind, data, position: (last?.position ?? 0) + 1 } });
    }
    refresh();
    return null;
  });
}

export async function deleteKnowledgeItemAction(itemId: string) {
  return safeAction(async () => {
    await db.knowledgeItem.delete({ where: { id: id.parse(itemId) } });
    refresh();
    return null;
  });
}

export async function setKnowledgeItemActiveAction(input: { itemId: string; active: boolean }) {
  return safeAction(async () => {
    const data = z.object({ itemId: id, active: z.boolean() }).parse(input);
    await db.knowledgeItem.update({ where: { id: data.itemId }, data: { active: data.active } });
    refresh();
    return null;
  });
}

export async function moveKnowledgeItemAction(input: { itemId: string; direction: "up" | "down" }) {
  return safeAction(async () => {
    const data = z.object({ itemId: id, direction: z.enum(["up", "down"]) }).parse(input);
    const item = await db.knowledgeItem.findUniqueOrThrow({ where: { id: data.itemId } });
    const siblings = await db.knowledgeItem.findMany({
      where: { agentId: item.agentId, kind: item.kind },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    const index = siblings.findIndex((s) => s.id === item.id);
    const target = data.direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= siblings.length) return null;
    [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
    await db.$transaction(siblings.map((s, i) => db.knowledgeItem.update({ where: { id: s.id }, data: { position: i + 1 } })));
    refresh();
    return null;
  });
}

export async function saveVariableAction(input: {
  agentId: string;
  variableId?: string | null;
  name: string;
  value: string;
  description?: string;
}) {
  return safeAction(async () => {
    const data = z
      .object({
        agentId: id,
        variableId: z.string().nullish(),
        name: z
          .string()
          .trim()
          .refine(isValidVariableName, "El nombre solo puede tener letras, números y guion bajo, y no empezar con número.")
          .refine((n) => !BUILTIN_VARIABLE_NAMES.has(n), "Ese nombre lo usa una variable integrada."),
        value: z.string().max(100_000),
        description: z.string().trim().max(500).default(""),
      })
      .parse(input);
    if (data.variableId) {
      await db.variable.update({
        where: { id: data.variableId, agentId: data.agentId },
        data: { name: data.name, value: data.value, description: data.description },
      });
    } else {
      await db.variable.create({
        data: { agentId: data.agentId, name: data.name, value: data.value, description: data.description },
      });
    }
    refresh();
    return null;
  });
}

export async function deleteVariableAction(variableId: string) {
  return safeAction(async () => {
    await db.variable.delete({ where: { id: id.parse(variableId) } });
    refresh();
    return null;
  });
}
