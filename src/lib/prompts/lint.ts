import { parsePrompt, type ParsedPrompt } from "./sections";
import { findExternalExpressions, findVariables } from "./variables";

export type LintSeverity = "error" | "warning" | "info";

export type LintIssue = {
  severity: LintSeverity;
  code:
    | "undefined-variable"
    | "external-expression"
    | "empty-section"
    | "duplicate-heading"
    | "invalid-json"
    | "level-jump"
    | "long-section";
  message: string;
  /** Section the issue belongs to; null for the preamble. */
  sectionKey: string | null;
  /** 1-based line in the whole document. */
  line: number;
};

export type LintOptions = {
  knownVariables: Iterable<string>;
  /** Sections with more approximate tokens than this get an info notice. */
  longSectionTokens?: number;
  countTokens?: (text: string) => number;
};

const JSON_FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*json[^\r\n]*\r?\n([\s\S]*?)^ {0,3}\1[ \t]*$/gim;

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

function jsonError(raw: string): string | null {
  try {
    JSON.parse(raw);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "JSON no válido";
  }
}

export function lintPrompt(text: string, options: LintOptions, parsed: ParsedPrompt = parsePrompt(text)): LintIssue[] {
  const src = text.slice(parsed.bom.length);
  const known = new Set(options.knownVariables);
  const issues: LintIssue[] = [];

  const chunks = [
    { key: null as string | null, start: 0, content: parsed.preamble, line: 1 },
    ...parsed.sections.map((s) => ({ key: s.key, start: s.start, content: s.heading + s.body, line: s.line })),
  ];

  for (const chunk of chunks) {
    const baseLine = chunk.line;
    const lineOf = (index: number) => baseLine + lineAt(chunk.content, index) - 1;

    for (const variable of findVariables(chunk.content)) {
      if (!known.has(variable.name)) {
        issues.push({
          severity: "warning",
          code: "undefined-variable",
          message: `La variable {{${variable.name}}} no está definida.`,
          sectionKey: chunk.key,
          line: lineOf(variable.index),
        });
      }
    }

    for (const expression of findExternalExpressions(chunk.content)) {
      issues.push({
        severity: "info",
        code: "external-expression",
        message: `Expresión externa (p. ej. n8n) que el laboratorio no resuelve: ${expression.raw}`,
        sectionKey: chunk.key,
        line: lineOf(expression.index),
      });
    }

    for (const match of chunk.content.matchAll(JSON_FENCE)) {
      const error = jsonError(match[2]);
      if (error) {
        issues.push({
          severity: "warning",
          code: "invalid-json",
          message: `Ejemplo JSON no válido: ${error}`,
          sectionKey: chunk.key,
          line: lineOf(match.index),
        });
      }
    }
  }

  const seenTitles = new Map<string, string>();
  let previousLevel = 0;
  for (const section of parsed.sections) {
    const ownText = section.body.trim();
    if (ownText === "" && section.childKeys.length === 0) {
      issues.push({
        severity: "warning",
        code: "empty-section",
        message: `La sección "${section.title || "(sin título)"}" está vacía.`,
        sectionKey: section.key,
        line: section.line,
      });
    }

    const titleKey = `${section.level}:${section.title.toLowerCase()}`;
    const firstKey = seenTitles.get(titleKey);
    if (firstKey) {
      issues.push({
        severity: "warning",
        code: "duplicate-heading",
        message: `Título repetido: "${section.title}".`,
        sectionKey: section.key,
        line: section.line,
      });
    } else {
      seenTitles.set(titleKey, section.key);
    }

    if (previousLevel > 0 && section.level > previousLevel + 1) {
      issues.push({
        severity: "info",
        code: "level-jump",
        message: `Salto de nivel: de ${"#".repeat(previousLevel)} a ${"#".repeat(section.level)}.`,
        sectionKey: section.key,
        line: section.line,
      });
    }
    previousLevel = section.level;

    if (options.longSectionTokens && options.countTokens) {
      const tokens = options.countTokens(src.slice(section.start, section.end));
      if (tokens > options.longSectionTokens) {
        issues.push({
          severity: "info",
          code: "long-section",
          message: `Sección larga: ≈${tokens.toLocaleString("es-CO")} tokens.`,
          sectionKey: section.key,
          line: section.line,
        });
      }
    }
  }

  return issues.sort((a, b) => a.line - b.line);
}
