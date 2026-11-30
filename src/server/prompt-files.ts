import "server-only";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { sha256 } from "./crypto";

export const PROMPTS_DIR = path.join(process.cwd(), "prompts");

export class PromptFileConflictError extends Error {
  constructor(readonly currentHash: string) {
    super("El archivo cambió fuera del editor. Recarga para ver la versión del disco antes de guardar.");
    this.name = "PromptFileConflictError";
  }
}

/** Resolves a path relative to prompts/, rejecting anything outside it or not ending in .md. */
export function resolvePromptPath(relative: string): string {
  const cleaned = relative.trim().replace(/^[/\\]+/, "");
  if (!cleaned.toLowerCase().endsWith(".md")) throw new Error("Solo se permiten archivos .md.");
  const full = path.resolve(PROMPTS_DIR, cleaned);
  if (!full.startsWith(PROMPTS_DIR + path.sep)) throw new Error("El archivo debe estar dentro de la carpeta prompts/.");
  return full;
}

export type PromptFileInfo = { path: string; size: number; modifiedAt: Date };

export async function listPromptFiles(): Promise<PromptFileInfo[]> {
  const out: PromptFileInfo[] = [];
  async function walk(dir: string, depth: number) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < 2) await walk(full, depth + 1);
      if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
        const info = await stat(full);
        out.push({
          path: path.relative(PROMPTS_DIR, full).split(path.sep).join("/"),
          size: info.size,
          modifiedAt: info.mtime,
        });
      }
    }
  }
  await walk(PROMPTS_DIR, 0);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export type PromptFileContent = { content: string; hash: string; modifiedAt: Date };

export async function readPromptFile(relative: string): Promise<PromptFileContent> {
  const full = resolvePromptPath(relative);
  const [content, info] = await Promise.all([readFile(full, "utf8"), stat(full)]);
  return { content, hash: sha256(content), modifiedAt: info.mtime };
}

export async function promptFileHash(relative: string): Promise<string | null> {
  try {
    return sha256(await readFile(resolvePromptPath(relative), "utf8"));
  } catch {
    return null;
  }
}

/**
 * Writes the working copy. When expectedHash is given and the file on disk no
 * longer matches it (edited in VS Code, for example), nothing is written.
 */
export async function writePromptFile(relative: string, content: string, expectedHash?: string): Promise<string> {
  const full = resolvePromptPath(relative);
  if (expectedHash) {
    const current = await promptFileHash(relative);
    if (current !== null && current !== expectedHash) throw new PromptFileConflictError(current);
  }
  await writeFile(full, content, "utf8");
  return sha256(content);
}

/** Creates a new file; missing folders (e.g. prompts/colombia/) are created too. */
export async function createPromptFile(relative: string, content: string): Promise<void> {
  const full = resolvePromptPath(relative);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, content, { encoding: "utf8", flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error(`Ya existe prompts/${relative}.`);
    throw error;
  });
}
