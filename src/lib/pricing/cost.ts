/**
 * Cost math for model calls. Rates are USD per million tokens.
 *
 * Usage convention (normalized by every provider adapter):
 * - inputTokens: prompt tokens NOT served from or written to the cache
 * - cacheReadTokens / cacheWriteTokens: prompt tokens read from / written to the cache
 */

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export type PriceTier = {
  /** The tier applies when total prompt tokens are strictly greater than this. 0 = base tier. */
  minPromptTokens: number;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number | null;
  cacheWritePerMTok: number | null;
};

export const EMPTY_USAGE: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

export function totalPromptTokens(usage: Usage): number {
  return usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
}

export function selectTier(tiers: PriceTier[], promptTokens: number): PriceTier | null {
  let selected: PriceTier | null = null;
  for (const tier of tiers) {
    const applies = tier.minPromptTokens === 0 || promptTokens > tier.minPromptTokens;
    if (applies && (!selected || tier.minPromptTokens > selected.minPromptTokens)) selected = tier;
  }
  return selected;
}

/** Returns null when no price is registered, so unknown costs are never shown as 0. */
export function computeCostUsd(usage: Usage, tiers: PriceTier[]): number | null {
  const tier = selectTier(tiers, totalPromptTokens(usage));
  if (!tier) return null;
  const cacheRead = tier.cacheReadPerMTok ?? tier.inputPerMTok;
  const cacheWrite = tier.cacheWritePerMTok ?? tier.inputPerMTok;
  return (
    (usage.inputTokens * tier.inputPerMTok +
      usage.outputTokens * tier.outputPerMTok +
      usage.cacheReadTokens * cacheRead +
      usage.cacheWriteTokens * cacheWrite) /
    1_000_000
  );
}

export function usdToCop(usd: number, copPerUsd: number | null): number | null {
  return copPerUsd ? usd * copPerUsd : null;
}

export function sumUsage(items: Usage[]): Usage {
  return items.reduce(
    (acc, u) => ({
      inputTokens: acc.inputTokens + u.inputTokens,
      outputTokens: acc.outputTokens + u.outputTokens,
      cacheReadTokens: acc.cacheReadTokens + u.cacheReadTokens,
      cacheWriteTokens: acc.cacheWriteTokens + u.cacheWriteTokens,
    }),
    EMPTY_USAGE,
  );
}
