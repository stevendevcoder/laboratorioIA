import { describe, expect, it } from "vitest";
import { DEFAULT_OUTPUT_FORMAT, bubblesText, extractJson, parseModelOutput, readOutputFormat, typingDelayMs } from "./parse";

describe("text mode", () => {
  it("splits on blank lines by default", () => {
    const out = parseModelOutput("Hola 🙂\n\n¿En qué te ayudo?\r\n\r\nSaludos", DEFAULT_OUTPUT_FORMAT);
    expect(out.bubbles.map((b) => b.content)).toEqual(["Hola 🙂", "¿En qué te ayudo?", "Saludos"]);
  });

  it("supports line and delimiter splitting", () => {
    const lines = parseModelOutput("a\nb\n\nc", { ...DEFAULT_OUTPUT_FORMAT, split: "lines" });
    expect(lines.bubbles).toHaveLength(3);
    const delimited = parseModelOutput("a ||| b|||c", { ...DEFAULT_OUTPUT_FORMAT, split: "delimiter" });
    expect(delimited.bubbles.map((b) => b.content)).toEqual(["a", "b", "c"]);
  });

  it("extracts quick replies from a prefixed line", () => {
    const out = parseModelOutput("¿Qué prefieres?\nBotones: Sí | No | Más info", {
      ...DEFAULT_OUTPUT_FORMAT,
      quickRepliesPrefix: "Botones:",
    });
    expect(out.bubbles.map((b) => b.content)).toEqual(["¿Qué prefieres?"]);
    expect(out.quickReplies).toEqual(["Sí", "No", "Más info"]);
  });
});

describe("json mode", () => {
  const format = readOutputFormat({
    mode: "json",
    itemsPath: "respuestas",
    typeField: "tipo",
    contentField: "contenido",
    typeMap: { audio: "audio", imagen: "image" },
    quickRepliesPath: "botones",
  });

  it("maps items to bubbles and keeps the structured payload", () => {
    const raw = '```json\n{"respuestas":[{"tipo":"audio","contenido":"1saludo.mp3"},{"tipo":"mensaje","contenido":"Hola"},{"tipo":"otro","contenido":"x"}],"botones":["Sí","No"],"nueva_etiqueta":null}\n```';
    const out = parseModelOutput(raw, format);
    expect(out.error).toBeUndefined();
    expect(out.bubbles).toEqual([
      { kind: "audio", content: "1saludo.mp3" },
      { kind: "text", content: "Hola" },
      { kind: "text", content: "x" },
    ]);
    expect(out.quickReplies).toEqual(["Sí", "No"]);
    expect(out.structured).toMatchObject({ nueva_etiqueta: null });
  });

  it("returns the raw text with an error when the JSON is invalid", () => {
    const out = parseModelOutput("no es json", format);
    expect(out.error).toMatch(/JSON no válido/);
    expect(out.bubbles).toEqual([{ kind: "text", content: "no es json" }]);
  });

  it("reports a missing items list", () => {
    expect(parseModelOutput('{"otra":[]}', format).error).toMatch(/respuestas/);
  });

  it("allows an empty response list (the agent chose not to reply)", () => {
    const out = parseModelOutput('{"respuestas":[]}', format);
    expect(out.error).toBeUndefined();
    expect(out.bubbles).toEqual([]);
  });
});

describe("JSON detected in text mode", () => {
  const raw = JSON.stringify({
    respuestas: [
      { tipo: "audio", contenido: "1saludo.mp3" },
      { tipo: "mensaje", contenido: "Aquí estoy, cuéntame." },
    ],
    nueva_etiqueta: "nuevos",
  });

  it("reads the respuestas list as bubbles and infers bubble kinds", () => {
    const out = parseModelOutput(raw, DEFAULT_OUTPUT_FORMAT);
    expect(out.detectedJson).toBe(true);
    expect(out.bubbles).toEqual([
      { kind: "audio", content: "1saludo.mp3" },
      { kind: "text", content: "Aquí estoy, cuéntame." },
    ]);
    expect(out.structured).toMatchObject({ nueva_etiqueta: "nuevos" });
  });

  it("accepts a fenced JSON reply", () => {
    const out = parseModelOutput("```json\n" + raw + "\n```", DEFAULT_OUTPUT_FORMAT);
    expect(out.bubbles).toHaveLength(2);
  });

  it("keeps plain text replies and JSON without a known list as text", () => {
    expect(parseModelOutput("Hola", DEFAULT_OUTPUT_FORMAT).detectedJson).toBeUndefined();
    const other = parseModelOutput('{"a":1}', DEFAULT_OUTPUT_FORMAT);
    expect(other.detectedJson).toBeUndefined();
    expect(other.bubbles).toEqual([{ kind: "text", content: '{"a":1}' }]);
  });
});

describe("helpers", () => {
  it("extracts JSON surrounded by text", () => {
    expect(extractJson('Respuesta: {"a":1} fin')).toEqual({ a: 1 });
  });

  it("falls back to the default format on invalid configuration", () => {
    expect(readOutputFormat({ mode: "xml" })).toEqual(DEFAULT_OUTPUT_FORMAT);
  });

  it("renders non-text bubbles as markers in plain text", () => {
    expect(bubblesText([{ kind: "audio", content: "a.mp3" }, { kind: "text", content: "Hola" }])).toBe(
      "[audio: a.mp3]\n\nHola",
    );
  });

  it("bounds typing delays", () => {
    expect(typingDelayMs("")).toBe(600);
    expect(typingDelayMs("x".repeat(1000))).toBe(4000);
  });
});
