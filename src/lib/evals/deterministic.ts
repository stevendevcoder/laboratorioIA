import { z } from "zod";
import type { Bubble } from "@/lib/output/parse";

/** Deterministic checks a test case can configure. All fields are optional. */
export const checksSchema = z.object({
  forbiddenPhrases: z.array(z.string().min(1)).default([]),
  requiredPhrases: z.array(z.string().min(1)).default([]),
  requiredAny: z.array(z.string().min(1)).default([]),
  maxBubbles: z.number().int().positive().nullable().default(null),
  maxCharsPerBubble: z.number().int().positive().nullable().default(null),
  maxTotalChars: z.number().int().positive().nullable().default(null),
  maxEmojis: z.number().int().nonnegative().nullable().default(null),
  /** Expected client name; greetings that use another name fail. */
  clientName: z.string().default(""),
  /** Money amounts must match prices registered in the knowledge base. */
  checkPrices: z.boolean().default(false),
  /** Apply the agent-level rules. */
  applyAgentRules: z.boolean().default(true),
});

export type ChecksConfig = z.output<typeof checksSchema>;

/** Agent-level rule: a regex that must (required) or must not (forbidden) match. */
export const agentRuleSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  pattern: z.string().min(1),
  kind: z.enum(["forbidden", "required"]),
});

export type AgentRule = z.output<typeof agentRuleSchema>;

export type CheckOutcome = { id: string; label: string; passed: boolean; detail?: string };

export type CheckContext = {
  bubbles: Bubble[];
  knownPrices: number[];
  agentRules: AgentRule[];
};

export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** "/regex/flags" is a regular expression; anything else is an accent- and case-insensitive phrase. */
export function phraseMatches(text: string, phrase: string): boolean {
  const regex = phrase.match(/^\/(.+)\/([a-z]*)$/);
  if (regex) {
    try {
      return new RegExp(regex[1], regex[2].includes("u") ? regex[2] : regex[2] + "u").test(text);
    } catch {
      return false;
    }
  }
  return normalizeText(text).includes(normalizeText(phrase));
}

const EMOJI = /\p{Extended_Pictographic}/gu;

export function countEmojis(text: string): number {
  return text.match(EMOJI)?.length ?? 0;
}

const NUMBER = String.raw`(\d[\d.,]*\d|\d)`;
const UNIT = String.raw`(mil|millones|mill[oó]n|k)`;
const CURRENCY_WORD = String.raw`(?:pesos?|cop|usd|ars|d[oó]lares?)`;
const NOT_PRECEDED = String.raw`(?<![\p{L}\d.,])`;
const END = String.raw`(?![\p{L}\d])`;

const MONEY_PATTERNS = [
  // $50.000 · US$ 20 · COP 80000 · $ 50 mil
  new RegExp(String.raw`(?:us\$|\$|\b(?:cop|usd|ars)\b)\s*${NUMBER}\s*${UNIT}?${END}`, "giu"),
  // 50.000 pesos · 50 mil pesos · 20 dólares
  new RegExp(String.raw`${NOT_PRECEDED}${NUMBER}\s*${UNIT}?\s*(?:de\s+)?${CURRENCY_WORD}${END}`, "giu"),
  // 50 mil · 50mil · 50k · 1,5 millones
  new RegExp(String.raw`${NOT_PRECEDED}${NUMBER}\s*${UNIT}${END}`, "giu"),
];

function parseAmount(digits: string, multiplier: string | undefined): number | null {
  let value: number;
  if (/^\d{1,3}([.,]\d{3})+$/.test(digits)) {
    value = Number(digits.replace(/[.,]/g, ""));
  } else {
    value = Number(digits.replace(",", "."));
  }
  if (!Number.isFinite(value)) return null;
  const unit = (multiplier ?? "").toLowerCase();
  if (unit === "mil" || unit === "k") value *= 1_000;
  if (unit.startsWith("mill")) value *= 1_000_000;
  return value;
}

/** Money amounts mentioned in a text, normalized to plain numbers. */
export function extractMoneyAmounts(text: string): number[] {
  const found = new Set<number>();
  for (const pattern of MONEY_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const amount = parseAmount(match[1], match[2]);
      if (amount !== null && amount > 0) found.add(amount);
    }
  }
  return [...found];
}

// Greeting words are matched in any case; the captured name must be capitalized.
const GREETING_NAME =
  /\b(?:[Hh]ola|[Bb]uen(?:os|as)\s+(?:d[ií]as|tardes|noches)|[Qq]uerid[oa]|[Ee]stimad[oa]|[Bb]ienvenid[oa])\s*,?\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,})/g;

const NOT_NAMES = new Set(["como", "que", "gracias", "bienvenido", "bienvenida", "soy", "aqui", "mi", "amor", "reina", "rey"]);

export function runDeterministicChecks(config: ChecksConfig, context: CheckContext): CheckOutcome[] {
  const text = context.bubbles.map((b) => b.content).join("\n");
  const textBubbles = context.bubbles.filter((b) => b.kind === "text");
  const results: CheckOutcome[] = [];

  for (const phrase of config.forbiddenPhrases) {
    const found = phraseMatches(text, phrase);
    results.push({
      id: `forbidden:${phrase}`,
      label: `No usa "${phrase}"`,
      passed: !found,
      detail: found ? "La respuesta contiene una expresión prohibida." : undefined,
    });
  }

  for (const phrase of config.requiredPhrases) {
    const found = phraseMatches(text, phrase);
    results.push({
      id: `required:${phrase}`,
      label: `Incluye "${phrase}"`,
      passed: found,
      detail: found ? undefined : "Falta una expresión obligatoria.",
    });
  }

  if (config.requiredAny.length > 0) {
    const passed = config.requiredAny.some((p) => phraseMatches(text, p));
    results.push({
      id: "required-any",
      label: `Incluye al menos una de: ${config.requiredAny.join(", ")}`,
      passed,
      detail: passed ? undefined : "No aparece ninguna de las expresiones esperadas.",
    });
  }

  if (config.maxBubbles !== null) {
    results.push({
      id: "max-bubbles",
      label: `Máximo ${config.maxBubbles} mensajes`,
      passed: context.bubbles.length <= config.maxBubbles,
      detail: `Envió ${context.bubbles.length}.`,
    });
  }

  if (config.maxCharsPerBubble !== null) {
    const longest = Math.max(0, ...textBubbles.map((b) => b.content.length));
    results.push({
      id: "max-chars-bubble",
      label: `Máximo ${config.maxCharsPerBubble} caracteres por mensaje`,
      passed: longest <= config.maxCharsPerBubble,
      detail: `El más largo tiene ${longest}.`,
    });
  }

  if (config.maxTotalChars !== null) {
    const total = textBubbles.reduce((sum, b) => sum + b.content.length, 0);
    results.push({
      id: "max-total-chars",
      label: `Máximo ${config.maxTotalChars} caracteres en total`,
      passed: total <= config.maxTotalChars,
      detail: `Total: ${total}.`,
    });
  }

  if (config.maxEmojis !== null) {
    const emojis = countEmojis(text);
    results.push({
      id: "max-emojis",
      label: `Máximo ${config.maxEmojis} emojis`,
      passed: emojis <= config.maxEmojis,
      detail: `Usó ${emojis}.`,
    });
  }

  if (config.clientName.trim()) {
    const expected = normalizeText(config.clientName.trim().split(/\s+/)[0]);
    const wrong = [...text.matchAll(GREETING_NAME)]
      .map((m) => m[1])
      .filter((name) => !NOT_NAMES.has(normalizeText(name)) && normalizeText(name) !== expected);
    results.push({
      id: "client-name",
      label: `Usa correctamente el nombre "${config.clientName}"`,
      passed: wrong.length === 0,
      detail: wrong.length ? `Llamó al cliente: ${[...new Set(wrong)].join(", ")}.` : undefined,
    });
  }

  if (config.checkPrices) {
    const known = new Set(context.knownPrices);
    const amounts = extractMoneyAmounts(text);
    const unknown = amounts.filter((a) => !known.has(a));
    results.push({
      id: "prices",
      label: "Precios coinciden con la base de conocimiento",
      passed: unknown.length === 0,
      detail:
        unknown.length > 0
          ? `Montos no registrados: ${unknown.map((a) => a.toLocaleString("es-CO")).join(", ")}.`
          : amounts.length === 0
            ? "No menciona montos."
            : undefined,
    });
  }

  if (config.applyAgentRules) {
    for (const rule of context.agentRules) {
      let matched = false;
      try {
        matched = new RegExp(rule.pattern, "iu").test(text);
      } catch {
        results.push({ id: `rule:${rule.id}`, label: rule.description, passed: false, detail: "Patrón de regla no válido." });
        continue;
      }
      const passed = rule.kind === "forbidden" ? !matched : matched;
      results.push({
        id: `rule:${rule.id}`,
        label: rule.description,
        passed,
        detail: passed ? undefined : rule.kind === "forbidden" ? "Incumple la regla." : "No cumple lo requerido.",
      });
    }
  }

  return results;
}
