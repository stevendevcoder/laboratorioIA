"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { buildSystemPrompt } from "@/lib/prompts/build";
import { approxTokens } from "@/lib/prompts/tokens";
import { safeAction } from "@/server/action";
import { sha256 } from "@/server/crypto";
import { db } from "@/server/db";
import { loadVariableValues } from "@/server/knowledge";
import {
  PromptFileConflictError,
  createPromptFile,
  promptFileHash,
  readPromptFile,
  resolvePromptPath,
  writePromptFile,
} from "@/server/prompt-files";
import { createVersion, setVersionStatus } from "@/server/versions";

const id = z.string().min(1);

async function agentFile(agentId: string) {
  const agent = await db.agent.findUniqueOrThrow({ where: { id: agentId } });
  if (!agent.promptFile) throw new Error("El agente no tiene un archivo de trabajo vinculado.");
  return { agent, file: agent.promptFile };
}

/** Links an existing prompts/*.md file. The first link also stores it as v1. */
export async function linkPromptFileAction(input: { agentId: string; path: string }) {
  return safeAction(async () => {
    const data = z.object({ agentId: id, path: z.string().min(1) }).parse(input);
    resolvePromptPath(data.path);
    const file = await readPromptFile(data.path);
    await db.agent.update({ where: { id: data.agentId }, data: { promptFile: data.path } });
    if ((await db.promptVersion.count({ where: { agentId: data.agentId } })) === 0) {
      await createVersion({ agentId: data.agentId, content: file.content, changeNote: `Importado desde prompts/${data.path}` });
    }
    refresh();
    return null;
  });
}

/** Creates a new working file, empty or from a saved version, and links it. */
export async function createPromptFileAction(input: { agentId: string; name: string; fromVersionId?: string | null }) {
  return safeAction(async () => {
    const data = z
      .object({
        agentId: id,
        name: z
          .string()
          .trim()
          .min(1, "Escribe un nombre de archivo.")
          .regex(/^[\w .-]+$/, "Usa solo letras, números, espacios, puntos, guiones y guion bajo."),
        fromVersionId: z.string().nullish(),
      })
      .parse(input);
    const path = data.name.toLowerCase().endsWith(".md") ? data.name : `${data.name}.md`;
    const content = data.fromVersionId
      ? (await db.promptVersion.findFirstOrThrow({ where: { id: data.fromVersionId, agentId: data.agentId } })).content
      : "# Nuevo prompt\n\nEscribe aquí las instrucciones del agente.\n";
    await createPromptFile(path, content);
    await db.agent.update({
      where: { id: data.agentId },
      data: { promptFile: path, ...(data.fromVersionId ? { baseVersionId: data.fromVersionId } : {}) },
    });
    refresh();
    return { path };
  });
}

export async function unlinkPromptFileAction(agentId: string) {
  return safeAction(async () => {
    await db.agent.update({ where: { id: id.parse(agentId) }, data: { promptFile: null } });
    refresh();
    return null;
  });
}

export type SaveFileResult = { hash: string } | { conflict: true; currentHash: string };

/** Saves the working copy unless it changed on disk since `expectedHash`. */
export async function savePromptFileAction(input: {
  agentId: string;
  content: string;
  expectedHash: string | null;
}): Promise<ActionResult<SaveFileResult>> {
  return safeAction(async () => {
    const data = z.object({ agentId: id, content: z.string().max(5_000_000), expectedHash: z.string().nullable() }).parse(input);
    const { file } = await agentFile(data.agentId);
    try {
      const hash = await writePromptFile(file, data.content, data.expectedHash ?? undefined);
      return { hash };
    } catch (error) {
      if (error instanceof PromptFileConflictError) return { conflict: true as const, currentHash: error.currentHash };
      throw error;
    }
  });
}

export async function getPromptFileHashAction(agentId: string) {
  return safeAction(async () => {
    const { file } = await agentFile(id.parse(agentId));
    return { hash: await promptFileHash(file) };
  });
}

export async function readPromptFileAction(agentId: string) {
  return safeAction(async () => {
    const { file } = await agentFile(id.parse(agentId));
    const { content, hash } = await readPromptFile(file);
    return { content, hash };
  });
}

/** Saves the working copy and stores it as a new immutable version. */
export async function saveVersionAction(input: {
  agentId: string;
  content: string;
  expectedHash: string | null;
  changeNote: string;
}) {
  return safeAction(async () => {
    const data = z
      .object({
        agentId: id,
        content: z.string().min(1, "El prompt está vacío.").max(5_000_000),
        expectedHash: z.string().nullable(),
        changeNote: z.string().trim().min(1, "Describe brevemente el cambio.").max(1000),
      })
      .parse(input);
    const { agent, file } = await agentFile(data.agentId);
    const latest = await db.promptVersion.findFirst({ where: { agentId: agent.id }, orderBy: { number: "desc" } });
    if (latest && latest.contentHash === sha256(data.content)) {
      throw new Error(`El contenido es idéntico a la v${latest.number}; no hay cambios que guardar.`);
    }
    const hash = await writePromptFile(file, data.content, data.expectedHash ?? undefined);
    const version = await createVersion({
      agentId: agent.id,
      content: data.content,
      changeNote: data.changeNote,
      parentId: agent.baseVersionId,
    });
    refresh();
    return { hash, versionId: version.id, number: version.number };
  });
}

export async function setVersionStatusAction(input: { versionId: string; status: "DRAFT" | "CANDIDATE" | "PRODUCTION" }) {
  return safeAction(async () => {
    const data = z.object({ versionId: id, status: z.enum(["DRAFT", "CANDIDATE", "PRODUCTION"]) }).parse(input);
    await setVersionStatus(data.versionId, data.status);
    refresh();
    return null;
  });
}

/** Replaces the working copy with a saved version (the change is saved as a new version later). */
export async function restoreVersionAction(input: { agentId: string; versionId: string }) {
  return safeAction(async () => {
    const data = z.object({ agentId: id, versionId: id }).parse(input);
    const { file } = await agentFile(data.agentId);
    const version = await db.promptVersion.findFirstOrThrow({ where: { id: data.versionId, agentId: data.agentId } });
    await writePromptFile(file, version.content);
    await db.agent.update({ where: { id: data.agentId }, data: { baseVersionId: version.id } });
    refresh();
    return { number: version.number };
  });
}

export async function getVersionContentAction(input: { agentId: string; versionId: string }) {
  return safeAction(async () => {
    const data = z.object({ agentId: id, versionId: id }).parse(input);
    const version = await db.promptVersion.findFirstOrThrow({ where: { id: data.versionId, agentId: data.agentId } });
    return { content: version.content, number: version.number };
  });
}

export async function saveSectionMetaAction(input: {
  agentId: string;
  key: string;
  tags: string[];
  color: string | null;
  notes: string;
}) {
  return safeAction(async () => {
    const data = z
      .object({
        agentId: id,
        key: z.string().min(1),
        tags: z.array(z.string().trim().min(1).max(40)).max(20),
        color: z.string().max(20).nullable(),
        notes: z.string().max(5000),
      })
      .parse(input);
    await db.sectionMeta.upsert({
      where: { agentId_key: { agentId: data.agentId, key: data.key } },
      create: data,
      update: { tags: data.tags, color: data.color, notes: data.notes },
    });
    return null;
  });
}

/** Exact prompt the model would receive for the given text (not stored). */
export async function previewAssembledAction(input: { agentId: string; content: string; disabledSectionKeys?: string[] }) {
  return safeAction(async () => {
    const data = z
      .object({ agentId: id, content: z.string(), disabledSectionKeys: z.array(z.string()).default([]) })
      .parse(input);
    const agent = await db.agent.findUniqueOrThrow({ where: { id: data.agentId }, select: { timeZone: true } });
    const variables = await loadVariableValues(data.agentId, agent.timeZone);
    const built = buildSystemPrompt({ template: data.content, variables, disabledSectionKeys: data.disabledSectionKeys });
    return { content: built.content, missing: built.missing, empty: built.empty, used: built.used, tokens: approxTokens(built.content) };
  });
}
