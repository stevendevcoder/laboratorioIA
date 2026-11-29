import "server-only";
import type { ProviderKind } from "@/generated/prisma/client";
import { decryptSecret } from "./crypto";
import { db } from "./db";
import { monthlySpendUsd } from "./llm";
import { getAdapter, type RemoteModel } from "./providers";

/** Provider data safe to send to the browser: the encrypted key is never included. */
export async function listProvidersForSettings() {
  const providers = await db.provider.findMany({
    orderBy: { kind: "asc" },
    include: { models: { include: { prices: { orderBy: { minPromptTokens: "asc" } } }, orderBy: { displayName: "asc" } } },
  });
  return Promise.all(
    providers.map(async (p) => ({
      kind: p.kind,
      name: p.name,
      baseUrl: p.baseUrl ?? "",
      enabled: p.enabled,
      hasKey: !!p.apiKeyEncrypted,
      apiKeyHint: p.apiKeyHint,
      needsApiKey: getAdapter(p.kind).needsApiKey,
      monthlyBudgetUsd: p.monthlyBudgetUsd === null ? null : Number(p.monthlyBudgetUsd),
      budgetMode: p.budgetMode,
      spentThisMonthUsd: await monthlySpendUsd(p.kind),
      models: p.models.map((m) => ({
        id: m.id,
        modelId: m.modelId,
        displayName: m.displayName,
        contextWindow: m.contextWindow,
        maxOutputTokens: m.maxOutputTokens,
        supportsTemperature: m.supportsTemperature,
        active: m.active,
        notes: m.notes,
        prices: m.prices.map((t) => ({
          minPromptTokens: t.minPromptTokens,
          inputPerMTok: Number(t.inputPerMTok),
          outputPerMTok: Number(t.outputPerMTok),
          cacheReadPerMTok: t.cacheReadPerMTok === null ? null : Number(t.cacheReadPerMTok),
          cacheWritePerMTok: t.cacheWritePerMTok === null ? null : Number(t.cacheWritePerMTok),
          sourceUrl: t.sourceUrl,
          verifiedAt: t.verifiedAt.toISOString(),
        })),
      })),
    })),
  );
}

export type ProviderSettings = Awaited<ReturnType<typeof listProvidersForSettings>>[number];

export async function providerContext(kind: ProviderKind) {
  const provider = await db.provider.findUniqueOrThrow({ where: { kind } });
  return {
    provider,
    ctx: {
      apiKey: provider.apiKeyEncrypted ? decryptSecret(provider.apiKeyEncrypted) : undefined,
      baseUrl: provider.baseUrl ?? undefined,
    },
  };
}

/** Imports the selected remote models. Prices come only from the provider's own API (OpenRouter, Ollama). */
export async function importRemoteModels(kind: ProviderKind, modelIds: string[]) {
  const { provider, ctx } = await providerContext(kind);
  const remote = await getAdapter(kind).listModels(ctx);
  const wanted = new Set(modelIds);
  const selected = remote.filter((m: RemoteModel) => wanted.has(m.modelId));
  const verifiedAt = new Date();

  for (const m of selected) {
    const model = await db.model.upsert({
      where: { providerId_modelId: { providerId: provider.id, modelId: m.modelId } },
      create: {
        providerId: provider.id,
        modelId: m.modelId,
        displayName: m.displayName,
        contextWindow: m.contextWindow,
        maxOutputTokens: m.maxOutputTokens,
        // Unknown support: off until verified, so requests never fail because of it.
        supportsTemperature: kind === "OLLAMA" || kind === "OPENROUTER",
      },
      update: {
        contextWindow: m.contextWindow ?? undefined,
        maxOutputTokens: m.maxOutputTokens ?? undefined,
      },
    });
    if (m.pricing) {
      await db.pricingEntry.deleteMany({ where: { modelRefId: model.id } });
      await db.pricingEntry.create({
        data: {
          modelRefId: model.id,
          minPromptTokens: 0,
          inputPerMTok: m.pricing.inputPerMTok,
          outputPerMTok: m.pricing.outputPerMTok,
          cacheReadPerMTok: m.pricing.cacheReadPerMTok,
          cacheWritePerMTok: m.pricing.cacheWritePerMTok,
          sourceUrl: m.pricing.sourceUrl,
          verifiedAt,
          notes: kind === "OLLAMA" ? "Modelo local: sin costo por token." : "Precio importado de la API oficial de OpenRouter.",
        },
      });
    }
  }
  return selected.length;
}
