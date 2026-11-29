import "server-only";
import { db } from "./db";

/** Active models with their base-tier prices, for selectors and cost estimates. */
export async function listSelectableModels() {
  const models = await db.model.findMany({
    where: { active: true, provider: { enabled: true } },
    include: { provider: true, prices: { orderBy: { minPromptTokens: "asc" } } },
    orderBy: [{ provider: { kind: "asc" } }, { displayName: "asc" }],
  });
  return models.map((m) => {
    const base = m.prices[0];
    return {
      id: m.id,
      modelId: m.modelId,
      label: `${m.displayName} · ${m.provider.name}`,
      displayName: m.displayName,
      providerKind: m.provider.kind,
      providerName: m.provider.name,
      hasKey: m.provider.kind === "OLLAMA" || !!m.provider.apiKeyEncrypted,
      supportsTemperature: m.supportsTemperature,
      maxOutputTokens: m.maxOutputTokens,
      inputPerMTok: base ? Number(base.inputPerMTok) : null,
      outputPerMTok: base ? Number(base.outputPerMTok) : null,
      cacheReadPerMTok: base?.cacheReadPerMTok != null ? Number(base.cacheReadPerMTok) : null,
    };
  });
}

export type SelectableModel = Awaited<ReturnType<typeof listSelectableModels>>[number];
