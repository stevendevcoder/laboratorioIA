import type { Metadata } from "next";
import { ComparisonHistory, ModelRanking } from "@/features/comparator/components/comparison-history";
import { NewComparisonForm } from "@/features/comparator/components/new-comparison-form";
import { PROMPT_STATUS_LABELS } from "@/lib/labels";
import { getAgentOr404 } from "@/server/agents";
import { listComparisons, modelRanking } from "@/server/comparisons";
import { readSettings } from "@/server/conversations";
import { db } from "@/server/db";
import { listSelectableModels } from "@/server/models";
import { getSettings } from "@/server/settings";
import { getActiveVariant, listVariants } from "@/server/variants";

export const metadata: Metadata = { title: "Comparador" };

/**
 * Default scenarios: affordable models verified on 2026-11-19 (see the seed and the README),
 * in this order, when their provider has an API key.
 */
const RECOMMENDED_MODEL_IDS = ["gpt-6-luna", "gpt-5.6-luna", "gpt-5-mini", "claude-haiku-5-5"];

export default async function ComparatorPage({ params, searchParams }: PageProps<"/agentes/[agentId]/comparador">) {
  const { agentId } = await params;
  const { from } = await searchParams;
  await getAgentOr404(agentId);
  const active = await getActiveVariant(agentId);

  const [variants, conversations, versions, models, settings, history, ranking] = await Promise.all([
    listVariants(agentId),
    db.conversation.findMany({
      where: { agentId, kind: "PLAYGROUND", messages: { some: { role: "USER" } } },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, title: true, updatedAt: true, settings: true, _count: { select: { messages: true } } },
    }),
    db.promptVersion.findMany({
      where: { agentId },
      orderBy: { number: "desc" },
      select: { id: true, number: true, status: true, variantId: true },
    }),
    listSelectableModels(),
    getSettings(),
    listComparisons(agentId),
    modelRanking(agentId),
  ]);

  const sources: Record<string, string> = {};
  const ordered = [...variants].sort((a, b) => Number(b.id === active.id) - Number(a.id === active.id));
  for (const variant of ordered) {
    if (variant.promptFile) sources[`working:${variant.id}`] = `${variant.name} · copia de trabajo (archivo)`;
    for (const v of versions.filter((x) => x.variantId === variant.id)) {
      sources[v.id] = `${variant.name} · v${v.number} · ${PROMPT_STATUS_LABELS[v.status]}`;
    }
  }

  const withKey = models.filter((m) => m.hasKey);
  const recommended = RECOMMENDED_MODEL_IDS.map((id) => withKey.find((m) => m.modelId === id)).filter((m) => m !== undefined);
  const defaultModelIds = [...new Set([...recommended, ...withKey, ...models].map((m) => m.id))];

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Nueva comparación</h2>
          <p className="text-sm text-muted-foreground">
            Elige un chat del Playground: sus mensajes del cliente se envían, uno por uno, a cada escenario. Así ves cómo
            responde cada modelo a la misma conversación completa, con su costo y su latencia.
          </p>
        </div>
        <NewComparisonForm
          agentId={agentId}
          conversations={conversations.map((c) => ({
            id: c.id,
            title: c.title,
            updatedAt: c.updatedAt.toISOString(),
            messages: c._count.messages,
            source: readSettings(c.settings).source,
          }))}
          models={models.map((m) => ({
            id: m.id,
            modelId: m.modelId,
            label: m.label,
            providerKind: m.providerKind,
            hasKey: m.hasKey,
            supportsTemperature: m.supportsTemperature,
            maxOutputTokens: m.maxOutputTokens,
            inputPerMTok: m.inputPerMTok,
            outputPerMTok: m.outputPerMTok,
          }))}
          sources={sources}
          initialConversationId={typeof from === "string" ? from : null}
          defaultModelIds={defaultModelIds}
          copPerUsd={settings.copPerUsd}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Ranking de modelos</h2>
        <ModelRanking rows={ranking} copPerUsd={settings.copPerUsd} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Historial</h2>
        <ComparisonHistory agentId={agentId} items={history} />
      </section>
    </div>
  );
}
