import { describe, expect, it } from "vitest";
import {
  deleteSection,
  detectEol,
  duplicateSection,
  insertSection,
  moveSection,
  parsePrompt,
  removeSections,
  renameSection,
  replacePreamble,
  replaceSectionContent,
  sectionSubtreeText,
  serializePrompt,
  slugify,
} from "./sections";

const crlf = (s: string) => s.replace(/\n/g, "\r\n");

const SAMPLE = [
  "Eres un asistente.",
  "",
  "## 🎙️ Estilo y voz",
  "- Breve.",
  "",
  "## Salida obligatoria (formato)",
  "```json",
  "# esto no es un título",
  "{ \"a\": 1 }",
  "```",
  "",
  "# Ejemplos",
  "## SECCIÓN 1: SALUDO",
  "### 1.1 Saludo simple",
  "Hola",
  "### 1.1 Saludo simple",
  "Repetido",
  "## Notas finales ##",
  "Fin sin salto de línea",
].join("\n");

describe("parsePrompt", () => {
  it("round-trips LF, CRLF and BOM documents byte for byte", () => {
    for (const text of [SAMPLE, crlf(SAMPLE), "﻿" + crlf(SAMPLE), "", "solo texto", "# T"]) {
      expect(serializePrompt(parsePrompt(text))).toBe(text);
    }
  });

  it("builds the heading tree and ignores headings inside code fences", () => {
    const parsed = parsePrompt(SAMPLE);
    expect(parsed.sections.map((s) => [s.level, s.title])).toEqual([
      [2, "🎙️ Estilo y voz"],
      [2, "Salida obligatoria (formato)"],
      [1, "Ejemplos"],
      [2, "SECCIÓN 1: SALUDO"],
      [3, "1.1 Saludo simple"],
      [3, "1.1 Saludo simple"],
      [2, "Notas finales"],
    ]);
    expect(parsed.preamble).toBe("Eres un asistente.\n\n");
    expect(parsed.rootKeys).toEqual(["estilo-y-voz", "salida-obligatoria-formato", "ejemplos"]);
    const ejemplos = parsed.sections.find((s) => s.key === "ejemplos")!;
    expect(ejemplos.childKeys).toEqual(["ejemplos/seccion-1-saludo", "ejemplos/notas-finales"]);
  });

  it("gives duplicated headings unique keys", () => {
    const keys = parsePrompt(SAMPLE).sections.map((s) => s.key);
    expect(keys).toContain("ejemplos/seccion-1-saludo/1-1-saludo-simple");
    expect(keys).toContain("ejemplos/seccion-1-saludo/1-1-saludo-simple-2");
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("reports 1-based line numbers", () => {
    const parsed = parsePrompt(SAMPLE);
    expect(parsed.sections[0].line).toBe(3);
    expect(parsed.sections[2].line).toBe(12);
  });

  it("does not treat #hashtags or 4-space indented lines as headings", () => {
    const parsed = parsePrompt("#hashtag\n    # código\n# Real\n");
    expect(parsed.sections.map((s) => s.title)).toEqual(["Real"]);
  });
});

describe("detectEol / slugify", () => {
  it("detects the dominant line ending", () => {
    expect(detectEol("a\r\nb\r\nc")).toBe("\r\n");
    expect(detectEol("a\nb")).toBe("\n");
  });

  it("slugifies accents and emojis", () => {
    expect(slugify("🎯 Objetivos principales")).toBe("objetivos-principales");
    expect(slugify("Clasificación por etapas")).toBe("clasificacion-por-etapas");
    expect(slugify("🎙️")).toBe("seccion");
  });
});

describe("section edits", () => {
  it("replaces a section's own content and keeps CRLF endings", () => {
    const text = crlf(SAMPLE);
    const out = replaceSectionContent(text, "estilo-y-voz", "## Estilo\n- Muy breve.\n");
    expect(out).toContain("## Estilo\r\n- Muy breve.\r\n## Salida obligatoria");
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("adds a line break when the new content would merge with the next heading", () => {
    const out = replaceSectionContent(SAMPLE, "estilo-y-voz", "## Estilo\n- Sin salto");
    expect(out).toContain("- Sin salto\n## Salida obligatoria");
  });

  it("edits the preamble", () => {
    expect(replacePreamble(SAMPLE, "Nuevo inicio")).toMatch(/^Nuevo inicio\n## 🎙️/);
  });

  it("renames keeping the level", () => {
    const out = renameSection(SAMPLE, "ejemplos/seccion-1-saludo", "Saludos");
    expect(out).toContain("\n## Saludos\n### 1.1");
  });

  it("deletes a section with its descendants", () => {
    const out = deleteSection(SAMPLE, "ejemplos/seccion-1-saludo");
    expect(out).not.toContain("1.1 Saludo simple");
    expect(out).toContain("# Ejemplos\n## Notas finales ##");
  });

  it("removes several sections, skipping keys nested in removed ones", () => {
    const out = removeSections(SAMPLE, [
      "ejemplos",
      "ejemplos/seccion-1-saludo",
      "estilo-y-voz",
    ]);
    expect(parsePrompt(out).sections.map((s) => s.title)).toEqual(["Salida obligatoria (formato)"]);
  });

  it("moves a section among its siblings", () => {
    const out = moveSection(SAMPLE, "ejemplos/notas-finales", 0);
    const titles = parsePrompt(out).sections.map((s) => s.title);
    expect(titles.slice(2, 5)).toEqual(["Ejemplos", "Notas finales", "SECCIÓN 1: SALUDO"]);
    expect(out).toContain("Fin sin salto de línea\n## SECCIÓN 1");
    expect(out.length).toBe(SAMPLE.length + 1);
  });

  it("moving to the same index returns the same text", () => {
    expect(moveSection(SAMPLE, "estilo-y-voz", 0)).toBe(SAMPLE);
  });

  it("inserts after, inside and at the end", () => {
    const after = insertSection(SAMPLE, { after: "estilo-y-voz" }, "Nueva");
    expect(after).toContain("- Breve.\n\n## Nueva\n\n## Salida");

    const inside = parsePrompt(insertSection(SAMPLE, { inside: "ejemplos/seccion-1-saludo" }, "1.2 Otro"));
    const child = inside.sections.find((s) => s.title === "1.2 Otro")!;
    expect(child.level).toBe(3);
    expect(child.parentKey).toBe("ejemplos/seccion-1-saludo");

    const end = insertSection(SAMPLE, { atEnd: true }, "Última");
    expect(end.endsWith("Fin sin salto de línea\n## Última\n\n")).toBe(true);
  });

  it("duplicates a section right after itself", () => {
    const out = duplicateSection(SAMPLE, "estilo-y-voz");
    expect(out).toContain("- Breve.\n\n## 🎙️ Estilo y voz (copia)\n- Breve.\n\n## Salida");
  });

  it("returns a subtree's raw text", () => {
    expect(sectionSubtreeText(SAMPLE, "ejemplos/seccion-1-saludo")).toBe(
      "## SECCIÓN 1: SALUDO\n### 1.1 Saludo simple\nHola\n### 1.1 Saludo simple\nRepetido\n",
    );
  });

  it("keeps the BOM through edits", () => {
    const out = renameSection("﻿# A\ntexto\n", "a", "B");
    expect(out).toBe("﻿# B\ntexto\n");
  });
});
