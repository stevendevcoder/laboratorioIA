import { describe, expect, it } from "vitest";
import { computeCostUsd, selectTier, sumUsage, totalPromptTokens, usdToCop, type PriceTier } from "./cost";

const base: PriceTier = {
  minPromptTokens: 0,
  inputPerMTok: 3,
  outputPerMTok: 15,
  cacheReadPerMTok: 0.3,
  cacheWritePerMTok: 3.75,
};
const long: PriceTier = {
  minPromptTokens: 200_000,
  inputPerMTok: 6,
  outputPerMTok: 22.5,
  cacheReadPerMTok: 0.6,
  cacheWritePerMTok: 7.5,
};

describe("selectTier", () => {
  it("uses the base tier up to the threshold and the long tier above it", () => {
    expect(selectTier([base, long], 200_000)).toBe(base);
    expect(selectTier([long, base], 200_001)).toBe(long);
  });

  it("returns null without tiers and ignores tiers whose threshold is not reached", () => {
    expect(selectTier([], 10)).toBeNull();
    expect(selectTier([long], 10)).toBeNull();
  });
});

describe("computeCostUsd", () => {
  it("prices each token type at its own rate", () => {
    const cost = computeCostUsd(
      { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 100_000 },
      [base],
    );
    // 3 + 1.5 + 0.3 + 0.375
    expect(cost).toBeCloseTo(5.175, 10);
  });

  it("selects the tier using the total prompt tokens, cache included", () => {
    const usage = { inputTokens: 150_000, outputTokens: 1000, cacheReadTokens: 60_000, cacheWriteTokens: 0 };
    expect(totalPromptTokens(usage)).toBe(210_000);
    expect(computeCostUsd(usage, [base, long])).toBeCloseTo((150_000 * 6 + 1000 * 22.5 + 60_000 * 0.6) / 1e6, 10);
  });

  it("falls back to the input rate when cache rates are not registered", () => {
    const tier = { ...base, cacheReadPerMTok: null, cacheWritePerMTok: null };
    expect(computeCostUsd({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 0 }, [tier])).toBe(3);
  });

  it("returns null (unknown), not zero, when there is no price", () => {
    expect(computeCostUsd({ inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 }, [])).toBeNull();
  });

  it("is zero for free models with zero rates", () => {
    const free = { minPromptTokens: 0, inputPerMTok: 0, outputPerMTok: 0, cacheReadPerMTok: 0, cacheWritePerMTok: 0 };
    expect(computeCostUsd({ inputTokens: 5000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 }, [free])).toBe(0);
  });
});

describe("helpers", () => {
  it("converts to COP only when a rate is configured", () => {
    expect(usdToCop(2, 4000)).toBe(8000);
    expect(usdToCop(2, null)).toBeNull();
  });

  it("sums usage", () => {
    const u = { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 };
    expect(sumUsage([u, u])).toEqual({ inputTokens: 2, outputTokens: 4, cacheReadTokens: 6, cacheWriteTokens: 8 });
  });
});
