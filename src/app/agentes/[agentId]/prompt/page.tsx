import type { Metadata } from "next";
import { LinkFilePanel } from "@/features/prompt/components/link-file-panel";
import { PromptWorkspace } from "@/features/prompt/components/prompt-workspace";
import { BUILTIN_VARIABLE_NAMES } from "@/lib/knowledge/variables";
import { getAgentOr404 } from "@/server/agents";
import { db } from "@/server/db";
import { listSelectableModels } from "@/server/models";
import { listPromptFiles, readPromptFile } from "@/server/prompt-files";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Editor de prompt" };

export default async function PromptPage({ params }: PageProps<"/agentes/[agentId]/prompt">) {
  const { agentId } = await params;
  const agent = await getAgentOr404(agentId);

  let file: Awaited<ReturnType<typeof readPromptFile>> | null = null;
  if (agent.promptFile) {
    try {
      file = await readPromptFile(agent.promptFile);
    } catch {
      file = null;
    }
  }

  if (!agent.promptFile || !file) {
    const [files, versions, agents] = await Promise.all([
      listPromptFiles(),
      db.promptVersion.findMany({ where: { agentId }, orderBy: { number: "desc" }, select: { id: true, number: true, changeNote: true } }),
      db.agent.findMany({ where: { promptFile: { not: null } }, select: { name: true, promptFile: true } }),
    ]);
    return (
      <LinkFilePanel
        agentId={agentId}
        missingFile={agent.promptFile}
        versions={versions}
        files={files.map((f) => ({
          path: f.path,
          size: f.size,
          modifiedAt: f.modifiedAt.toISOString(),
          linkedTo: agents.find((a) => a.promptFile === f.path)?.name ?? null,
        }))}
      />
    );
  }

  const [base, meta, custom, models, settings] = await Promise.all([
    agent.baseVersionId
      ? db.promptVersion.findUnique({ where: { id: agent.baseVersionId }, select: { id: true, number: true, content: true } })
      : null,
    db.sectionMeta.findMany({ where: { agentId } }),
    db.variable.findMany({ where: { agentId }, select: { name: true } }),
    listSelectableModels(),
    getSettings(),
  ]);

  return (
    <PromptWorkspace
      agentId={agentId}
      filePath={agent.promptFile}
      initialContent={file.content}
      initialHash={file.hash}
      base={base}
      knownVariables={[...BUILTIN_VARIABLE_NAMES, ...custom.map((v) => v.name)]}
      sectionMeta={Object.fromEntries(meta.map((m) => [m.key, { tags: m.tags, color: m.color, notes: m.notes }]))}
      models={models.map((m) => ({ id: m.id, label: m.label, inputPerMTok: m.inputPerMTok, cacheReadPerMTok: m.cacheReadPerMTok }))}
      copPerUsd={settings.copPerUsd}
    />
  );
}
