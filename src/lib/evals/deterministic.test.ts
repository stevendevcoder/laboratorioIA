import { describe, expect, it } from "vitest";
import {
  checksSchema,
  countEmojis,
  extractMoneyAmounts,
  phraseMatches,
  runDeterministicChecks,
  type AgentRule,
} from "./deterministic";

const bubbles = (...texts: string[]) => texts.map((content) => ({ kind: "text" as const, content }));
const config = (overrides: Record<string, unknown> = {}) => checksSchema.parse(overrides);
const run = (texts: string[], overrides: Record<string, unknown> = {}, extra: Partial<{ knownPrices: number[]; agentRules: AgentRule[] }> = {}) =>
  runDeterministicChecks(config(overrides), {
    bubbles: bubbles(...texts),
    knownPrices: extra.knownPrices ?? [],
    agentRules: extra.agentRules ?? [],
  });

describe("phraseMatches", () => {
  it("ignores case and accents for plain phrases", () => {
    expect(phraseMatches("Te lo GARANTIZO", "garantizo")).toBe(true);
    expect(phraseMatches("Está garantízado", "garantizado")).toBe(true);
    expect(phraseMatches("hola", "adiós")).toBe(false);
  });

  it("supports /regex/flags", () => {
    expect(phraseMatches("Soy Marta", "/\\bMarta\\b/")).toBe(true);
    expect(phraseMatches("Soy Martha", "/\\bMarta\\b/")).toBe(false);
    expect(phraseMatches("x", "/[/")).toBe(false);
  });
});

describe("extractMoneyAmounts", () => {
  it("normalizes the usual ways of writing prices", () => {
    expect(extractMoneyAmounts("Cuesta $50.000")).toEqual([50000]);
    expect(extractMoneyAmounts("son 80.000 pesos")).toEqual([80000]);
    expect(extractMoneyAmounts("50 mil o 50mil o 50k")).toEqual([50000]);
    expect(extractMoneyAmounts("1,5 millones de pesos")).toEqual([1500000]);
    expect(extractMoneyAmounts("US$ 20 o 20 dólares")).toEqual([20]);
    expect(extractMoneyAmounts("un millón")).toEqual([]);
  });

  it("ignores numbers that are not money", () => {
    expect(extractMoneyAmounts("En 3 días, a las 5 de la tarde, paso 2")).toEqual([]);
  });

  it("does not swallow the sentence's final period", () => {
    expect(extractMoneyAmounts("El precio es $50.000.")).toEqual([50000]);
  });
});

describe("runDeterministicChecks", () => {
  it("flags forbidden and missing required phrases", () => {
    const results = run(["Te garantizo resultados en 3 días"], {
      forbiddenPhrases: ["garantizo"],
      requiredPhrases: ["asistente"],
    });
    expect(results.map((r) => r.passed)).toEqual([false, false]);
  });

  it("checks bubble count, length and emojis", () => {
    const results = run(["Hola 😀😀", "x".repeat(50), "fin"], {
      maxBubbles: 2,
      maxCharsPerBubble: 40,
      maxTotalChars: 100,
      maxEmojis: 1,
    });
    expect(Object.fromEntries(results.map((r) => [r.id, r.passed]))).toEqual({
      "max-bubbles": false,
      "max-chars-bubble": false,
      "max-total-chars": true,
      "max-emojis": false,
    });
  });

  it("detects a wrong client name in greetings", () => {
    expect(run(["Hola Laura, ¿cómo estás?"], { clientName: "Ana María" })[0].passed).toBe(false);
    expect(run(["Hola Ana, ¿cómo estás?"], { clientName: "Ana María" })[0].passed).toBe(true);
    expect(run(["Hola, ¿cómo estás?"], { clientName: "Ana" })[0].passed).toBe(true);
  });

  it("validates prices against the knowledge base", () => {
    const ok = run(["La lectura cuesta $50.000"], { checkPrices: true }, { knownPrices: [50000] });
    expect(ok[0].passed).toBe(true);
    const bad = run(["Te la dejo en 25 mil"], { checkPrices: true }, { knownPrices: [50000] });
    expect(bad[0].passed).toBe(false);
    expect(bad[0].detail).toContain("25.000");
  });

  it("applies agent rules unless disabled", () => {
    const rules: AgentRule[] = [
      { id: "no-garantias", description: "No garantiza resultados", pattern: "garantiz", kind: "forbidden" },
      { id: "ia", description: "Se presenta como IA", pattern: "\\bIA\\b|inteligencia artificial", kind: "required" },
    ];
    const results = run(["Soy la asistente con IA. Te garantizo todo"], {}, { agentRules: rules });
    expect(results.map((r) => [r.id, r.passed])).toEqual([
      ["rule:no-garantias", false],
      ["rule:ia", true],
    ]);
    expect(run(["texto"], { applyAgentRules: false }, { agentRules: rules })).toEqual([]);
  });

  it("counts emojis", () => {
    expect(countEmojis("hola 🙂 ✨ 🔮")).toBe(3);
    expect(countEmojis("sin emojis")).toBe(0);
  });
});
