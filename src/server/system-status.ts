import "server-only";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { describeDatabaseError } from "@/lib/db-errors";
import { db } from "./db";

export type CheckResult = {
  ok: boolean;
  summary: string;
  details?: string[];
};

const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

export async function checkDatabase(): Promise<CheckResult> {
  if (!process.env.DATABASE_URL) {
    return { ok: false, summary: "Falta DATABASE_URL en el archivo .env." };
  }
  try {
    const [{ version }] = await db.$queryRaw<{ version: string }[]>`SELECT version()`;
    // Fails with P2021 until the first migration is applied.
    await db.setting.count();
    return { ok: true, summary: "Conectada", details: [version.split(",")[0]] };
  } catch (error) {
    return { ok: false, summary: describeDatabaseError(error) };
  }
}

export async function checkOllama(): Promise<CheckResult> {
  const baseUrl = process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_URL;
  try {
    const signal = AbortSignal.timeout(2000);
    const [versionRes, tagsRes] = await Promise.all([
      fetch(`${baseUrl}/api/version`, { signal, cache: "no-store" }),
      fetch(`${baseUrl}/api/tags`, { signal, cache: "no-store" }),
    ]);
    if (!versionRes.ok || !tagsRes.ok) {
      return { ok: false, summary: `Ollama respondió con un error (${versionRes.status}).` };
    }
    const { version } = (await versionRes.json()) as { version?: string };
    const { models = [] } = (await tagsRes.json()) as { models?: { name: string }[] };
    return {
      ok: true,
      summary: `Activo${version ? ` (versión ${version})` : ""}`,
      details:
        models.length > 0
          ? models.map((m) => m.name)
          : ["Sin modelos descargados todavía."],
    };
  } catch {
    return { ok: false, summary: `Ollama no responde en ${baseUrl}.` };
  }
}

export async function checkPromptsFolder(): Promise<CheckResult> {
  const folder = path.join(process.cwd(), "prompts");
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    const files = entries.filter((e) => e.isFile() && e.name.endsWith(".md")).map((e) => e.name);
    return {
      ok: true,
      summary: files.length === 1 ? "1 archivo .md" : `${files.length} archivos .md`,
      details: files,
    };
  } catch {
    return { ok: false, summary: "No existe la carpeta prompts/ en la raíz del proyecto." };
  }
}
