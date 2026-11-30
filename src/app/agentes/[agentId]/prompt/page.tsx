import type { Metadata } from "next";
import { LinkFilePanel } from "@/features/prompt/components/link-file-panel";
import { PromptWorkspace } from "@/features/prompt/components/prompt-workspace";
import { BUILTIN_VARIABLE_NAMES } from "@/lib/knowledge/variables";
import { getAgentOr404 } from "@/server/agents";
import { db } from "@/server/db";
import { listSelectableModels } from "@/server/models";
import { listPromptFiles, readPromptFile } from "@/server/prompt-files";
import { getSettings } from "@/server/settings";
import { getActiveVariant } from "@/server/variants";

export const metadata: Metadata = { title: "Editor de prompt" };

export default async function PromptPage({ params }: PageProps<"/agentes/[agentId]/prompt">) {
  const { agentId } = await params;
  await getAgentOr404(agentId);
  const variant = await getActiveVariant(agentId);

  let file: Awaited<ReturnType<typeof readPromptFile>> | null = null;
  if (variant.promptFile) {
    try {
      file = await readPromptFile(variant.promptFile);
    } catch {
      file = null;
    }
  }

  if (!variant.promptFile || !file) {
    const [files, versions, linked] = await Promise.all([
      listPromptFiles(),
      db.promptVersion.findMany({
        where: { agentId },
        orderBy: [{ variant: { position: "asc" } }, { number: "desc" }],
        select: { id: true, number: true, changeNote: true, variant: { select: { name: true } } },
      }),
      db.promptVariant.findMany({
        where: { promptFile: { not: null } },
        select: { name: true, promptFile: true, agent: { select: { name: true } } },
      }),
    ]);
    return (
      <LinkFilePanel
        key={variant.id}
        variantId={variant.id}
        variantName={variant.name}
        folder={variant.slug}
        missingFile={variant.promptFile}
        versions={versions.map((v) => ({ id: v.id, number: v.number, changeNote: `${v.variant.name} · ${v.changeNote}` }))}
        files={files.map((f) => ({
          path: f.path,
          size: f.size,
          modifiedAt: f.modifiedAt.toISOString(),
          linkedTo:
            linked
              .filter((v) => v.promptFile === f.path)
              .map((v) => `${v.agent.name} · ${v.name}`)
              .join(", ") || null,
        }))}
      />
    );
  }

  const [base, meta, custom, models, settings] = await Promise.all([
    variant.baseVersionId
      ? db.promptVersion.findUnique({ where: { id: variant.baseVersionId }, select: { id: true, number: true, content: true } })
      : null,
    db.sectionMeta.findMany({ where: { agentId } }),
    db.variable.findMany({ where: { agentId }, select: { name: true } }),
    listSelectableModels(),
    getSettings(),
  ]);

  return (
    <PromptWorkspace
      key={variant.id}
      agentId={agentId}
      variantId={variant.id}
      variantName={variant.name}
      filePath={variant.promptFile}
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
