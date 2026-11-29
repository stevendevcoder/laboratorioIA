import { describe, expect, it } from "vitest";
import { approxTokens } from "./tokens";
import { lintPrompt } from "./lint";
import { findExternalExpressions, findVariables, isValidVariableName, renderTemplate } from "./variables";

describe("variables", () => {
  it("finds lab variables and ignores external n8n expressions", () => {
    const text = "Precios: {{precios}} y {{ servicios }}. CBU: {{ $('Variables Principales').item.json.datos_cbu }}";
    expect(findVariables(text).map((v) => v.name)).toEqual(["precios", "servicios"]);
    expect(findExternalExpressions(text)).toHaveLength(1);
  });

  it("renders known values, keeps unknown ones and reports empty values", () => {
    const result = renderTemplate("Hoy es {{fecha_hoy}}. {{metodos_pago}} {{otra}}", {
      fecha_hoy: "martes",
      metodos_pago: "",
    });
    expect(result.output).toBe("Hoy es martes.  {{otra}}");
    expect(result.used.sort()).toEqual(["fecha_hoy", "metodos_pago"]);
    expect(result.missing).toEqual(["otra"]);
    expect(result.empty).toEqual(["metodos_pago"]);
  });

  it("does not touch external expressions when rendering", () => {
    const text = "{{ $json.x }} {{servicios}}";
    expect(renderTemplate(text, { servicios: "A" }).output).toBe("{{ $json.x }} A");
  });

  it("validates variable names", () => {
    expect(isValidVariableName("metodos_pago")).toBe(true);
    expect(isValidVariableName("2precios")).toBe(false);
    expect(isValidVariableName("con espacio")).toBe(false);
  });
});

describe("approxTokens", () => {
  it("counts tokens and tolerates special-token strings", () => {
    expect(approxTokens("")).toBe(0);
    expect(approxTokens("Hola, ¿cómo estás?")).toBeGreaterThan(2);
    expect(approxTokens("texto <|endoftext|> texto")).toBeGreaterThan(3);
  });
});

describe("lintPrompt", () => {
  const text = [
    "Intro {{servicios}}",
    "## Reglas",
    "Usa {{desconocida}}.",
    "## Vacía",
    "## Ejemplo",
    "```json",
    "{ \"a\": 1, // comentario",
    "}",
    "```",
    "## Reglas",
    "Otra vez {{ $json.cbu }}",
    "#### Salto",
    "texto",
  ].join("\n");

  const issues = lintPrompt(text, { knownVariables: ["servicios"] });
  const codes = issues.map((i) => [i.code, i.line]);

  it("flags undefined variables with their line", () => {
    expect(codes).toContainEqual(["undefined-variable", 3]);
    expect(codes.filter(([c]) => c === "undefined-variable")).toHaveLength(1);
  });

  it("flags empty sections, duplicates, invalid JSON, external expressions and level jumps", () => {
    expect(codes).toContainEqual(["empty-section", 4]);
    expect(codes).toContainEqual(["invalid-json", 6]);
    expect(codes).toContainEqual(["duplicate-heading", 10]);
    expect(codes).toContainEqual(["external-expression", 11]);
    expect(codes).toContainEqual(["level-jump", 12]);
  });

  it("accepts valid JSON examples", () => {
    expect(lintPrompt("## A\n```json\n{\"ok\": true}\n```\n", { knownVariables: [] })).toEqual([]);
  });

  it("flags long sections when a counter is provided", () => {
    const long = lintPrompt("## Larga\n" + "palabra ".repeat(50), {
      knownVariables: [],
      longSectionTokens: 10,
      countTokens: approxTokens,
    });
    expect(long.map((i) => i.code)).toEqual(["long-section"]);
  });
});
