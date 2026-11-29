import { z } from "zod";

/**
 * How an agent's raw model output is turned into chat bubbles and quick replies.
 * Configured per agent so the playground mirrors the production channel.
 */

export const BUBBLE_KINDS = ["text", "audio", "image", "video", "file"] as const;
export type BubbleKind = (typeof BUBBLE_KINDS)[number];

export const outputFormatSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("text"),
    /** blank-lines: split on empty lines; lines: every line; delimiter: custom string; none: one bubble. */
    split: z.enum(["blank-lines", "lines", "delimiter", "none"]).default("blank-lines"),
    delimiter: z.string().default("|||"),
    /** A line starting with this prefix becomes quick-reply buttons separated by "|". Empty = disabled. */
    quickRepliesPrefix: z.string().default(""),
  }),
  z.object({
    mode: z.literal("json"),
    /** Dot path to the array of items, e.g. "respuestas". */
    itemsPath: z.string().min(1).default("respuestas"),
    typeField: z.string().min(1).default("tipo"),
    contentField: z.string().min(1).default("contenido"),
    /** Maps item type values to bubble kinds; unknown types are shown as text. */
    typeMap: z.record(z.string(), z.enum(BUBBLE_KINDS)).default({}),
    /** Dot path to an array of quick-reply strings. Empty = disabled. */
    quickRepliesPath: z.string().default(""),
  }),
]);

export type OutputFormat = z.output<typeof outputFormatSchema>;
export type TextOutputFormat = Extract<OutputFormat, { mode: "text" }>;
export type JsonOutputFormat = Extract<OutputFormat, { mode: "json" }>;

export const DEFAULT_OUTPUT_FORMAT: TextOutputFormat = {
  mode: "text",
  split: "blank-lines",
  delimiter: "|||",
  quickRepliesPrefix: "",
};

export type Bubble = { kind: BubbleKind; content: string };

export type ParsedOutput = {
  bubbles: Bubble[];
  quickReplies: string[];
  /** Parsed JSON payload (JSON mode or detected JSON), shown in the inspector. */
  structured?: unknown;
  /** Set when the agent is in text mode but the reply was a JSON object and was read as such. */
  detectedJson?: boolean;
  /** Set when the output did not match the configured format. */
  error?: string;
};

export function readOutputFormat(value: unknown): OutputFormat {
  const parsed = outputFormatSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_OUTPUT_FORMAT;
}

function getPath(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, part) => {
    if (current && typeof current === "object") return (current as Record<string, unknown>)[part];
    return undefined;
  }, value);
}

/** Extracts a JSON object even when wrapped in a ```json fence or surrounded by text. */
export function extractJson(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new Error("La respuesta no contiene un objeto JSON.");
  }
}

export const DEFAULT_JSON_FORMAT: JsonOutputFormat = {
  mode: "json",
  itemsPath: "respuestas",
  typeField: "tipo",
  contentField: "contenido",
  typeMap: {},
  quickRepliesPath: "",
};

/** Common type names (Spanish and English) recognised when the agent has no explicit map. */
const DEFAULT_KINDS: Record<string, BubbleKind> = {
  text: "text",
  texto: "text",
  mensaje: "text",
  message: "text",
  audio: "audio",
  "nota de voz": "audio",
  voz: "audio",
  voice: "audio",
  image: "image",
  imagen: "image",
  foto: "image",
  photo: "image",
  video: "video",
  file: "file",
  archivo: "file",
  documento: "file",
  document: "file",
  pdf: "file",
};

/** Alternative list names tried when the reply is detected as JSON in text mode. */
const DETECT_ITEM_PATHS = ["respuestas", "mensajes", "responses", "messages"];

function parseText(raw: string, format: TextOutputFormat): ParsedOutput {
  let body = raw.replace(/\r\n/g, "\n").trim();
  let quickReplies: string[] = [];

  if (format.quickRepliesPrefix) {
    const lines = body.split("\n");
    const kept: string[] = [];
    for (const line of lines) {
      if (line.trimStart().startsWith(format.quickRepliesPrefix)) {
        const options = line.trimStart().slice(format.quickRepliesPrefix.length).split("|");
        quickReplies.push(...options.map((o) => o.trim()).filter(Boolean));
      } else {
        kept.push(line);
      }
    }
    body = kept.join("\n").trim();
    quickReplies = [...new Set(quickReplies)];
  }

  const parts =
    format.split === "blank-lines"
      ? body.split(/\n\s*\n/)
      : format.split === "lines"
        ? body.split("\n")
        : format.split === "delimiter" && format.delimiter
          ? body.split(format.delimiter)
          : [body];

  const bubbles = parts.map((p) => p.trim()).filter(Boolean).map((content) => ({ kind: "text" as const, content }));
  return { bubbles, quickReplies };
}

function parseJson(raw: string, format: JsonOutputFormat): ParsedOutput {
  let structured: unknown;
  try {
    structured = extractJson(raw);
  } catch (error) {
    return {
      bubbles: raw.trim() ? [{ kind: "text", content: raw.trim() }] : [],
      quickReplies: [],
      error: error instanceof Error ? `JSON no válido: ${error.message}` : "JSON no válido.",
    };
  }

  const items = getPath(structured, format.itemsPath);
  if (!Array.isArray(items)) {
    return {
      bubbles: [],
      quickReplies: [],
      structured,
      error: `No se encontró la lista "${format.itemsPath}" en la respuesta.`,
    };
  }

  const bubbles: Bubble[] = [];
  for (const item of items) {
    if (typeof item === "string") {
      bubbles.push({ kind: "text", content: item });
      continue;
    }
    const type = String(getPath(item, format.typeField) ?? "").toLowerCase();
    const content = getPath(item, format.contentField);
    if (content === undefined || content === null || String(content).trim() === "") continue;
    const kind = format.typeMap[type] ?? DEFAULT_KINDS[type] ?? "text";
    bubbles.push({ kind, content: String(content) });
  }

  const replies = format.quickRepliesPath ? getPath(structured, format.quickRepliesPath) : undefined;
  const quickReplies = Array.isArray(replies) ? replies.map(String).filter((r) => r.trim() !== "") : [];

  return { bubbles, quickReplies, structured };
}

/** True when the reply is (or is fenced as) a single JSON object. */
function looksLikeJsonObject(raw: string): boolean {
  const body = raw.trim();
  return (body.startsWith("{") && body.endsWith("}")) || /^```(?:json)?\s*\{[\s\S]*\}\s*```$/i.test(body);
}

export function parseModelOutput(raw: string, format: OutputFormat): ParsedOutput {
  if (format.mode === "json") return parseJson(raw, format);
  // Agents that answer with JSON (e.g. for n8n) are shown as bubbles even if the
  // output format was never configured.
  if (looksLikeJsonObject(raw)) {
    for (const itemsPath of DETECT_ITEM_PATHS) {
      const parsed = parseJson(raw, { ...DEFAULT_JSON_FORMAT, itemsPath });
      if (!parsed.error) return { ...parsed, detectedJson: true };
    }
  }
  return parseText(raw, format);
}

/** Plain text of the bubbles, used by evaluators and as conversation history. */
export function bubblesText(bubbles: Bubble[]): string {
  return bubbles
    .map((b) => (b.kind === "text" ? b.content : `[${b.kind}: ${b.content}]`))
    .join("\n\n");
}

/** Simulated typing delay for a bubble, in milliseconds. */
export function typingDelayMs(content: string, msPerChar = 35, min = 600, max = 4000): number {
  return Math.round(Math.min(max, Math.max(min, content.length * msPerChar)));
}
