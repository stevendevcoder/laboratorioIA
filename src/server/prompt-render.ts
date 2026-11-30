import "server-only";
import { buildSystemPrompt, type BuiltPrompt } from "@/lib/prompts/build";
import type { PromptSource } from "@/lib/prompts/source";
import { sha256 } from "./crypto";
import { db } from "./db";
import { loadVariableValues } from "./knowledge";
import { readPromptFile } from "./prompt-files";
import { getActiveVariant } from "./variants";

export { isWorkingSource, parsePromptSource, type PromptSource } from "@/lib/prompts/source";

export type RenderedAgentPrompt = BuiltPrompt & {
  renderedPromptId: string;
  promptVersionId: string | null;
};

export async function loadTemplate(agentId: string, source: PromptSource): Promise<{ template: string; promptVersionId: string | null }> {
  if (source.type === "version") {
    const version = await db.promptVersion.findFirstOrThrow({ where: { id: source.versionId, agentId } });
    return { template: version.content, promptVersionId: version.id };
  }
  const variant = source.variantId
    ? await db.promptVariant.findFirstOrThrow({ where: { id: source.variantId, agentId } })
    : await getActiveVariant(agentId);
  if (!variant.promptFile) {
    throw new Error(`«${variant.name}» no tiene un archivo de trabajo. Vincúlalo o súbelo en la pestaña Prompt.`);
  }
  const file = await readPromptFile(variant.promptFile);
  return { template: file.content, promptVersionId: null };
}

/**
 * Builds the exact system prompt for a call and stores it (deduplicated by hash)
 * so every message can show the prompt that was really sent.
 */
export async function renderAgentPrompt(
  agentId: string,
  source: PromptSource,
  disabledSectionKeys: string[] = [],
): Promise<RenderedAgentPrompt> {
  const agent = await db.agent.findUniqueOrThrow({ where: { id: agentId }, select: { timeZone: true } });
  const [{ template, promptVersionId }, variables] = await Promise.all([
    loadTemplate(agentId, source),
    loadVariableValues(agentId, agent.timeZone),
  ]);
  const built = buildSystemPrompt({ template, variables, disabledSectionKeys });
  const hash = sha256(`${agentId}\n${built.content}`);

  const upsert = () =>
    db.renderedPrompt.upsert({
      where: { hash },
      create: {
        hash,
        agentId,
        promptVersionId,
        content: built.content,
        variables: Object.fromEntries(built.used.map((name) => [name, variables[name]])),
        disabledSectionKeys: built.disabledSectionKeys,
        missingVariables: built.missing,
      },
      update: {},
      select: { id: true },
    });

  let rendered: { id: string };
  try {
    rendered = await upsert();
  } catch (error) {
    // Parallel calls with the same prompt (comparator scenarios) can race on the insert;
    // the row exists by now, so the second attempt just reads it.
    if ((error as { code?: unknown })?.code !== "P2002") throw error;
    rendered = await upsert();
  }

  return { ...built, renderedPromptId: rendered.id, promptVersionId };
}
