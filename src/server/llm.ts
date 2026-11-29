import "server-only";
import type { CallPurpose } from "@/generated/prisma/client";
import { computeCostUsd, type PriceTier, type Usage } from "@/lib/pricing/cost";
import { decryptSecret } from "./crypto";
import { db } from "./db";
import { getAdapter, ProviderError, type ChatParams, type ChatResult, type ChatTurn } from "./providers";

export class BudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetExceededError";
  }
}

export const DEFAULT_MAX_TOKENS = 4096;

export type UserParams = {
  maxTokens?: number;
  temperature?: number | null;
  effort?: "low" | "medium" | "high" | null;
};

function startOfMonth(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export async function monthlySpendUsd(providerKind: string): Promise<number> {
  const result = await db.llmCall.aggregate({
    where: { providerKind: providerKind as never, createdAt: { gte: startOfMonth() } },
    _sum: { costUsd: true },
  });
  return Number(result._sum.costUsd ?? 0);
}

export function tiersFromPrices(
  prices: { minPromptTokens: number; inputPerMTok: unknown; outputPerMTok: unknown; cacheReadPerMTok: unknown; cacheWritePerMTok: unknown }[],
): PriceTier[] {
  return prices.map((p) => ({
    minPromptTokens: p.minPromptTokens,
    inputPerMTok: Number(p.inputPerMTok),
    outputPerMTok: Number(p.outputPerMTok),
    cacheReadPerMTok: p.cacheReadPerMTok === null ? null : Number(p.cacheReadPerMTok),
    cacheWritePerMTok: p.cacheWritePerMTok === null ? null : Number(p.cacheWritePerMTok),
  }));
}

export async function loadModel(modelRefId: string) {
  const model = await db.model.findUnique({
    where: { id: modelRefId },
    include: { provider: true, prices: true },
  });
  if (!model) throw new ProviderError("El modelo seleccionado ya no existe.");
  return model;
}

/**
 * Checks the provider's monthly budget. BLOCK mode refuses the call; WARN mode
 * returns a warning. `extraUsd` lets batch runs check their estimate up front.
 */
export async function checkBudget(
  provider: { kind: string; name: string; monthlyBudgetUsd: unknown; budgetMode: string },
  extraUsd = 0,
): Promise<string | undefined> {
  if (provider.monthlyBudgetUsd === null || provider.monthlyBudgetUsd === undefined) return undefined;
  const budget = Number(provider.monthlyBudgetUsd);
  const spent = await monthlySpendUsd(provider.kind);
  if (spent + extraUsd < budget) return undefined;
  const message = `Presupuesto mensual de ${provider.name} alcanzado: US$ ${spent.toFixed(4)} de US$ ${budget.toFixed(2)}${extraUsd ? ` (más US$ ${extraUsd.toFixed(4)} estimados)` : ""}.`;
  if (provider.budgetMode === "BLOCK") throw new BudgetExceededError(message);
  return message;
}

export type RunChatInput = {
  modelRefId: string;
  system: string;
  messages: ChatTurn[];
  params?: UserParams;
  purpose: CallPurpose;
  agentId?: string;
  signal?: AbortSignal;
};

export type RunChatOutput = {
  result: ChatResult;
  costUsd: number | null;
  llmCallId: string;
  budgetWarning?: string;
  model: { id: string; modelId: string; displayName: string; providerKind: string };
};

export async function runChat(input: RunChatInput): Promise<RunChatOutput> {
  const model = await loadModel(input.modelRefId);
  const { provider } = model;
  if (!provider.enabled) throw new ProviderError(`El proveedor ${provider.name} está desactivado en Ajustes.`);
  if (!model.active) throw new ProviderError(`El modelo ${model.displayName} está desactivado en Ajustes.`);

  const budgetWarning = await checkBudget(provider);
  const adapter = getAdapter(provider.kind);

  let apiKey: string | undefined;
  if (provider.apiKeyEncrypted) apiKey = decryptSecret(provider.apiKeyEncrypted);
  if (adapter.needsApiKey && !apiKey) throw new ProviderError(`Falta la API key de ${provider.name}. Configúrala en Ajustes.`);

  const requested = input.params ?? {};
  const maxTokens = Math.min(
    Math.max(1, requested.maxTokens ?? DEFAULT_MAX_TOKENS),
    model.maxOutputTokens ?? Number.MAX_SAFE_INTEGER,
  );
  const params: ChatParams = {
    maxTokens,
    ...(model.supportsTemperature && typeof requested.temperature === "number" ? { temperature: requested.temperature } : {}),
    ...((provider.kind === "ANTHROPIC" || provider.kind === "OPENAI") && requested.effort ? { effort: requested.effort } : {}),
    ...(provider.kind === "OLLAMA" && model.contextWindow ? { contextWindow: model.contextWindow } : {}),
  };

  const base = {
    providerKind: provider.kind,
    modelId: model.modelId,
    modelRefId: model.id,
    purpose: input.purpose,
    agentId: input.agentId ?? null,
  };

  let result: ChatResult;
  try {
    result = await adapter.chat(
      { model: model.modelId, system: input.system, messages: input.messages, params },
      { apiKey, baseUrl: provider.baseUrl ?? undefined, signal: input.signal },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido";
    await db.llmCall.create({ data: { ...base, error: message.slice(0, 1000) } });
    throw error instanceof ProviderError ? error : new ProviderError(message);
  }

  const costUsd = result.providerCostUsd ?? computeCostUsd(result.usage, tiersFromPrices(model.prices));
  const call = await db.llmCall.create({
    data: {
      ...base,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      cacheReadTokens: result.usage.cacheReadTokens,
      cacheWriteTokens: result.usage.cacheWriteTokens,
      latencyMs: Math.round(result.latencyMs),
      costUsd,
    },
    select: { id: true },
  });

  return {
    result,
    costUsd,
    llmCallId: call.id,
    budgetWarning,
    model: { id: model.id, modelId: model.modelId, displayName: model.displayName, providerKind: provider.kind },
  };
}

/** Estimated cost of one call given approximate token counts; null when no price is registered. */
export function estimateCallCost(
  prices: Parameters<typeof tiersFromPrices>[0],
  inputTokens: number,
  outputTokens: number,
): number | null {
  const usage: Usage = { inputTokens, outputTokens, cacheReadTokens: 0, cacheWriteTokens: 0 };
  return computeCostUsd(usage, tiersFromPrices(prices));
}
