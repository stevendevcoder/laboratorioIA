import type { Metadata } from "next";
import { PlaygroundView } from "@/features/playground/components/playground-view";
import type { SectionOption } from "@/features/playground/types";
import { PROMPT_STATUS_LABELS } from "@/lib/labels";
import { parsePrompt } from "@/lib/prompts/sections";
import { getAgentOr404 } from "@/server/agents";
import { conversationSettingsSchema, getConversationView, listConversations } from "@/server/conversations";
import { db } from "@/server/db";
import { listSelectableModels } from "@/server/models";
import { readPromptFile } from "@/server/prompt-files";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Playground" };

function sectionOptions(content: string): SectionOption[] {
  return parsePrompt(content).sections.map((s) => ({ key: s.key, title: s.title, level: s.level }));
}

export default async function PlaygroundPage({ params, searchParams }: PageProps<"/agentes/[agentId]/playground">) {
  const { agentId } = await params;
  const { c } = await searchParams;
  const agent = await getAgentOr404(agentId);

  const [conversations, versions, models, settings, working] = await Promise.all([
    listConversations(agentId),
    db.promptVersion.findMany({ where: { agentId }, orderBy: { number: "desc" }, select: { id: true, number: true, status: true, content: true } }),
    listSelectableModels(),
    getSettings(),
    agent.promptFile ? readPromptFile(agent.promptFile).then((f) => f.content, () => null) : Promise.resolve(null),
  ]);

  const sources: Record<string, string> = {};
  const sectionsBySource: Record<string, SectionOption[]> = {};
  if (working !== null) {
    sources.working = "Copia de trabajo (archivo)";
    sectionsBySource.working = sectionOptions(working);
  }
  for (const v of versions) {
    sources[v.id] = `v${v.number} · ${PROMPT_STATUS_LABELS[v.status]}`;
    sectionsBySource[v.id] = sectionOptions(v.content);
  }

  const production = versions.find((v) => v.status === "PRODUCTION");
  const defaultModel = models.find((m) => m.id === settings.defaultModelRefId) ?? models.find((m) => m.hasKey) ?? null;
  const defaultSettings = conversationSettingsSchema.parse({
    source: working !== null ? "working" : (production?.id ?? versions[0]?.id ?? "working"),
    modelRefId: defaultModel?.id ?? null,
  });

  const conversationId = typeof c === "string" ? c : null;
  const initial =
    conversationId && conversations.some((x) => x.id === conversationId) ? await getConversationView(conversationId) : null;

  if (Object.keys(sources).length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        Este agente todavía no tiene prompt. Vincula un archivo en la pestaña Prompt para empezar a probarlo.
      </div>
    );
  }

  return (
    <PlaygroundView
      agentId={agentId}
      conversations={conversations.map((x) => ({
        id: x.id,
        title: x.title,
        updatedAt: x.updatedAt.toISOString(),
        messages: x._count.messages,
      }))}
      initial={initial}
      defaultSettings={defaultSettings}
      models={models.map((m) => ({
        id: m.id,
        label: m.label,
        providerKind: m.providerKind,
        hasKey: m.hasKey,
        supportsTemperature: m.supportsTemperature,
        maxOutputTokens: m.maxOutputTokens,
      }))}
      sources={sources}
      sectionsBySource={sectionsBySource}
      copPerUsd={settings.copPerUsd}
    />
  );
}
