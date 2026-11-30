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
  listPromptFiles,
  promptFileHash,
  readPromptFile,
  resolvePromptPath,
  writePromptFile,
} from "@/server/prompt-files";
import { createVariant, deleteVariant, getVariant, renameVariant, setActiveVariant } from "@/server/variants";
import { createVersion, setVersionStatus } from "@/server/versions";

const id = z.string().min(1);

async function variantFile(variantId: string) {
  const variant = await getVariant(variantId);
  if (!variant.promptFile) throw new Error(`«${variant.name}» no tiene un archivo de trabajo vinculado.`);
  return { variant, file: variant.promptFile };
}

const fileName = z
  .string()
  .trim()
  .min(1, "Escribe un nombre de archivo.")
  .regex(/^[\w .-]+$/, "Usa solo letras, números, espacios, puntos, guiones y guion bajo.");

/** Each variant (country) keeps its files in its own folder: prompts/<slug>/. */
function inVariantFolder(variant: { slug: string }, name: string) {
  return `${variant.slug}/${name}`;
}

const variantName = z.string().trim().min(1, "Escribe un nombre (por ejemplo, Colombia).").max(60);

/** Links an existing prompts/*.md file. The first link also stores it as v1. */
export async function linkPromptFileAction(input: { variantId: string; path: string }) {
  return safeAction(async () => {
    const data = z.object({ variantId: id, path: z.string().min(1) }).parse(input);
    resolvePromptPath(data.path);
    const file = await readPromptFile(data.path);
    await db.promptVariant.update({ where: { id: data.variantId }, data: { promptFile: data.path } });
    if ((await db.promptVersion.count({ where: { variantId: data.variantId } })) === 0) {
      await createVersion({ variantId: data.variantId, content: file.content, changeNote: `Importado desde prompts/${data.path}` });
    }
    refresh();
    return null;
  });
}

/** Creates a new working file, empty or from a saved version, and links it. */
export async function createPromptFileAction(input: { variantId: string; name: string; fromVersionId?: string | null }) {
  return safeAction(async () => {
    const data = z.object({ variantId: id, name: fileName, fromVersionId: z.string().nullish() }).parse(input);
    const variant = await getVariant(data.variantId);
    const path = inVariantFolder(variant, data.name.toLowerCase().endsWith(".md") ? data.name : `${data.name}.md`);
    const content = data.fromVersionId
      ? (await db.promptVersion.findFirstOrThrow({ where: { id: data.fromVersionId, agentId: variant.agentId } })).content
      : "# Nuevo prompt\n\nEscribe aquí las instrucciones del agente.\n";
    await createPromptFile(path, content);
    await db.promptVariant.update({
      where: { id: data.variantId },
      data: { promptFile: path, ...(data.fromVersionId ? { baseVersionId: data.fromVersionId } : {}) },
    });
    refresh();
    return { path };
  });
}

export type UploadResult = { path: string; number: number | null; savedPrevious: number | null };

/**
 * Uploads a .md file from the browser into a variant and saves it as a new version.
 * - Same name as the linked file: the working copy is replaced in place.
 * - Another name: it is written to prompts/<variant slug>/ as a new file (or a free variation of the name)
 *   and becomes the variant's working file; the previous file stays on disk untouched.
 * If the working copy had changes not saved as a version, they are saved first, so nothing is lost.
 */
export async function uploadPromptFileAction(input: { variantId: string; fileName: string; content: string }) {
  return safeAction(async (): Promise<UploadResult> => {
    const data = z
      .object({
        variantId: id,
        fileName: z.string().trim().min(1).max(200),
        content: z.string().max(5_000_000).refine((c) => c.trim().length > 0, "El archivo está vacío."),
      })
      .parse(input);
    if (!/\.md$/i.test(data.fileName)) throw new Error("Solo se pueden subir archivos .md.");
    const content = data.content;
    const variant = await getVariant(data.variantId);
    const safeName = data.fileName.replace(/[^\w .-]/g, "_");
    let savedPrevious: number | null = null;

    if (variant.promptFile && (await promptFileHash(variant.promptFile)) !== null) {
      const current = await readPromptFile(variant.promptFile);
      const latest = await db.promptVersion.findFirst({ where: { variantId: variant.id }, orderBy: { number: "desc" } });
      if (current.hash !== sha256(content) && (!latest || latest.contentHash !== current.hash)) {
        const backup = await createVersion({
          variantId: variant.id,
          content: current.content,
          changeNote: `Copia de trabajo (prompts/${variant.promptFile}) guardada antes de subir ${data.fileName}`,
          parentId: variant.baseVersionId,
        });
        savedPrevious = backup.number;
      }
    }

    let path: string;
    const linkedName = variant.promptFile?.split("/").pop();
    if (variant.promptFile && linkedName?.toLowerCase() === safeName.toLowerCase()) {
      path = variant.promptFile;
      await writePromptFile(path, content);
    } else {
      path = await freePromptFileName(inVariantFolder(variant, safeName));
      await createPromptFile(path, content);
      await db.promptVariant.update({ where: { id: variant.id }, data: { promptFile: path } });
    }

    const { baseVersionId } = await getVariant(variant.id);
    const latest = await db.promptVersion.findFirst({ where: { variantId: variant.id }, orderBy: { number: "desc" } });
    let number: number | null = null;
    if (!latest || latest.contentHash !== sha256(content)) {
      const version = await createVersion({
        variantId: variant.id,
        content,
        changeNote: `Subido desde el archivo ${data.fileName}`,
        parentId: baseVersionId,
      });
      number = version.number;
    }
    refresh();
    return { path, number, savedPrevious };
  });
}

/** "folder/name.md", or "folder/name-2.md", "folder/name-3.md"… if taken. */
async function freePromptFileName(name: string) {
  const files = new Set((await listPromptFiles()).map((f) => f.path.toLowerCase()));
  const base = name.replace(/\.md$/i, "");
  const ext = name.slice(base.length) || ".md";
  let candidate = `${base}${ext}`;
  for (let n = 2; files.has(candidate.toLowerCase()); n += 1) candidate = `${base}-${n}${ext}`;
  return candidate;
}

export async function unlinkPromptFileAction(variantId: string) {
  return safeAction(async () => {
    await db.promptVariant.update({ where: { id: id.parse(variantId) }, data: { promptFile: null } });
    refresh();
    return null;
  });
}

export type SaveFileResult = { hash: string } | { conflict: true; currentHash: string };

/** Saves the working copy unless it changed on disk since `expectedHash`. */
export async function savePromptFileAction(input: {
  variantId: string;
  content: string;
  expectedHash: string | null;
}): Promise<ActionResult<SaveFileResult>> {
  return safeAction(async () => {
    const data = z.object({ variantId: id, content: z.string().max(5_000_000), expectedHash: z.string().nullable() }).parse(input);
    const { file } = await variantFile(data.variantId);
    try {
      const hash = await writePromptFile(file, data.content, data.expectedHash ?? undefined);
      return { hash };
    } catch (error) {
      if (error instanceof PromptFileConflictError) return { conflict: true as const, currentHash: error.currentHash };
      throw error;
    }
  });
}

export async function getPromptFileHashAction(variantId: string) {
  return safeAction(async () => {
    const { file } = await variantFile(id.parse(variantId));
    return { hash: await promptFileHash(file) };
  });
}

export async function readPromptFileAction(variantId: string) {
  return safeAction(async () => {
    const { file } = await variantFile(id.parse(variantId));
    const { content, hash } = await readPromptFile(file);
    return { content, hash };
  });
}

/** Saves the working copy and stores it as a new immutable version. */
export async function saveVersionAction(input: {
  variantId: string;
  content: string;
  expectedHash: string | null;
  changeNote: string;
}) {
  return safeAction(async () => {
    const data = z
      .object({
        variantId: id,
        content: z.string().min(1, "El prompt está vacío.").max(5_000_000),
        expectedHash: z.string().nullable(),
        changeNote: z.string().trim().min(1, "Describe brevemente el cambio.").max(1000),
      })
      .parse(input);
    const { variant, file } = await variantFile(data.variantId);
    const latest = await db.promptVersion.findFirst({ where: { variantId: variant.id }, orderBy: { number: "desc" } });
    if (latest && latest.contentHash === sha256(data.content)) {
      throw new Error(`El contenido es idéntico a la v${latest.number}; no hay cambios que guardar.`);
    }
    const hash = await writePromptFile(file, data.content, data.expectedHash ?? undefined);
    const version = await createVersion({
      variantId: variant.id,
      content: data.content,
      changeNote: data.changeNote,
      parentId: variant.baseVersionId,
    });
    refresh();
    return { hash, versionId: version.id, number: version.number };
  });
}

// ─── Variants ────────────────────────────────────────────────────────────────

export async function selectVariantAction(input: { agentId: string; variantId: string }) {
  return safeAction(async () => {
    const data = z.object({ agentId: id, variantId: id }).parse(input);
    await setActiveVariant(data.agentId, data.variantId);
    refresh();
    return null;
  });
}

export async function createVariantAction(input: { agentId: string; name: string }) {
  return safeAction(async () => {
    const data = z.object({ agentId: id, name: variantName }).parse(input);
    const variant = await createVariant(data.agentId, data.name);
    refresh();
    return { id: variant.id };
  });
}

export async function renameVariantAction(input: { variantId: string; name: string }) {
  return safeAction(async () => {
    const data = z.object({ variantId: id, name: variantName }).parse(input);
    await renameVariant(data.variantId, data.name);
    refresh();
    return null;
  });
}

export async function deleteVariantAction(variantId: string) {
  return safeAction(async () => {
    await deleteVariant(id.parse(variantId));
    refresh();
    return null;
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
export async function restoreVersionAction(input: { variantId: string; versionId: string }) {
  return safeAction(async () => {
    const data = z.object({ variantId: id, versionId: id }).parse(input);
    const { file } = await variantFile(data.variantId);
    const version = await db.promptVersion.findFirstOrThrow({ where: { id: data.versionId, variantId: data.variantId } });
    await writePromptFile(file, version.content);
    await db.promptVariant.update({ where: { id: data.variantId }, data: { baseVersionId: version.id } });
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
