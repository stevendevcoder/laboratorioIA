/**
 * Markdown section model for long system prompts.
 *
 * Sections are a *view* over the raw text: every section owns the exact byte
 * range [start, end) of its heading line plus its body, so concatenating
 * bom + preamble + all sections reproduces the original document exactly.
 * All edit operations work on the raw text and return new raw text.
 */

export type Eol = "\r\n" | "\n";

export type Section = {
  /** Stable path key built from heading slugs, e.g. "reglas/seguridad". */
  key: string;
  level: number;
  title: string;
  /** Raw heading line including its line ending. */
  heading: string;
  /** Raw text after the heading line, up to the next heading. */
  body: string;
  /** Offsets relative to the document without BOM. */
  start: number;
  end: number;
  /** End offset of the section including all its descendants. */
  subtreeEnd: number;
  /** 1-based line number of the heading. */
  line: number;
  parentKey: string | null;
  childKeys: string[];
};

export type ParsedPrompt = {
  bom: string;
  eol: Eol;
  preamble: string;
  sections: Section[];
  rootKeys: string[];
};

const HEADING = /^ {0,3}(#{1,6})(?=[ \t]|$)[ \t]*(.*?)[ \t]*$/;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;

export function detectEol(text: string): Eol {
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  const lf = (text.match(/\n/g)?.length ?? 0) - crlf;
  return crlf > 0 && crlf >= lf ? "\r\n" : "\n";
}

export function normalizeEol(text: string, eol: Eol): string {
  return text.replace(/\r\n|\r|\n/g, eol);
}

export function slugify(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "seccion";
}

function cleanTitle(raw: string): string {
  // Optional closing sequence: "## Title ##" → "Title"; "##" alone → "".
  if (/^#+$/.test(raw)) return "";
  return raw.replace(/[ \t]+#+$/, "").trim();
}

function splitLines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

export function parsePrompt(text: string): ParsedPrompt {
  const bom = text.startsWith("﻿") ? "﻿" : "";
  const src = text.slice(bom.length);
  const eol = detectEol(src);

  const sections: Section[] = [];
  const rootKeys: string[] = [];
  const usedKeys = new Set<string>();
  const stack: Section[] = [];
  let fence: { char: string; length: number } | null = null;
  let offset = 0;
  let lineNumber = 0;
  let preambleEnd = src.length;

  for (const rawLine of splitLines(src)) {
    lineNumber += 1;
    const line = rawLine.replace(/\r?\n$/, "");
    const lineStart = offset;
    offset += rawLine.length;

    if (fence) {
      const close = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
      continue;
    }
    const open = line.match(FENCE_OPEN);
    if (open) {
      fence = { char: open[1][0], length: open[1].length };
      continue;
    }

    const match = line.match(HEADING);
    if (!match) continue;

    if (sections.length === 0) preambleEnd = lineStart;
    const previous = sections.at(-1);
    if (previous) previous.end = lineStart;

    const level = match[1].length;
    const title = cleanTitle(match[2]);
    while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop();
    const parent = stack.at(-1) ?? null;

    const base = (parent ? `${parent.key}/` : "") + slugify(title);
    let key = base;
    for (let n = 2; usedKeys.has(key); n += 1) key = `${base}-${n}`;
    usedKeys.add(key);

    const section: Section = {
      key,
      level,
      title,
      heading: rawLine,
      body: "",
      start: lineStart,
      end: src.length,
      subtreeEnd: src.length,
      line: lineNumber,
      parentKey: parent?.key ?? null,
      childKeys: [],
    };
    if (parent) parent.childKeys.push(key);
    else rootKeys.push(key);
    sections.push(section);
    stack.push(section);
  }

  for (let i = 0; i < sections.length; i += 1) {
    const section = sections[i];
    section.body = src.slice(section.start + section.heading.length, section.end);
    const next = sections.slice(i + 1).find((s) => s.level <= section.level);
    section.subtreeEnd = next ? next.start : src.length;
  }

  return { bom, eol, preamble: src.slice(0, preambleEnd), sections, rootKeys };
}

export function serializePrompt(parsed: ParsedPrompt): string {
  return parsed.bom + parsed.preamble + parsed.sections.map((s) => s.heading + s.body).join("");
}

export function findSection(parsed: ParsedPrompt, key: string): Section {
  const section = parsed.sections.find((s) => s.key === key);
  if (!section) throw new Error(`La sección "${key}" no existe.`);
  return section;
}

/** Raw text of a section with all its descendants. */
export function sectionSubtreeText(text: string, key: string): string {
  const parsed = parsePrompt(text);
  const section = findSection(parsed, key);
  const src = text.slice(parsed.bom.length);
  return src.slice(section.start, section.subtreeEnd);
}

function rebuild(text: string, edit: (src: string, parsed: ParsedPrompt) => string): string {
  const parsed = parsePrompt(text);
  return parsed.bom + edit(text.slice(parsed.bom.length), parsed);
}

function withTrailingEol(block: string, eol: Eol): string {
  return block === "" || block.endsWith("\n") ? block : block + eol;
}

/**
 * Replaces the section's own heading + body (not its children) with new content.
 * The content's line endings are normalized to the document's.
 */
export function replaceSectionContent(text: string, key: string, content: string): string {
  return rebuild(text, (src, parsed) => {
    const section = findSection(parsed, key);
    let next = normalizeEol(content, parsed.eol);
    if (section.end < src.length) next = withTrailingEol(next, parsed.eol);
    return src.slice(0, section.start) + next + src.slice(section.end);
  });
}

/** Replaces the preamble (text before the first heading). */
export function replacePreamble(text: string, content: string): string {
  return rebuild(text, (src, parsed) => {
    let next = normalizeEol(content, parsed.eol);
    if (parsed.sections.length > 0) next = withTrailingEol(next, parsed.eol);
    return next + src.slice(parsed.preamble.length);
  });
}

export function renameSection(text: string, key: string, title: string): string {
  return rebuild(text, (src, parsed) => {
    const section = findSection(parsed, key);
    const lineEnd = section.heading.match(/\r?\n$/)?.[0] ?? "";
    const heading = `${"#".repeat(section.level)} ${title.trim()}${lineEnd}`;
    return src.slice(0, section.start) + heading + src.slice(section.start + section.heading.length);
  });
}

export function deleteSection(text: string, key: string): string {
  return rebuild(text, (src, parsed) => {
    const section = findSection(parsed, key);
    return src.slice(0, section.start) + src.slice(section.subtreeEnd);
  });
}

/** Removes several sections (with descendants); used to build prompt variants. */
export function removeSections(text: string, keys: Iterable<string>): string {
  const wanted = new Set(keys);
  if (wanted.size === 0) return text;
  return rebuild(text, (src, parsed) => {
    let out = "";
    let cursor = 0;
    for (const section of parsed.sections) {
      if (!wanted.has(section.key) || section.start < cursor) continue;
      out += src.slice(cursor, section.start);
      cursor = section.subtreeEnd;
    }
    return out + src.slice(cursor);
  });
}

function siblingKeys(parsed: ParsedPrompt, section: Section): string[] {
  return section.parentKey ? findSection(parsed, section.parentKey).childKeys : parsed.rootKeys;
}

/** Moves a section (with descendants) to a new position among its siblings. */
export function moveSection(text: string, key: string, toIndex: number): string {
  return rebuild(text, (src, parsed) => {
    const section = findSection(parsed, key);
    const siblings = siblingKeys(parsed, section).map((k) => findSection(parsed, k));
    const from = siblings.findIndex((s) => s.key === key);
    const target = Math.max(0, Math.min(toIndex, siblings.length - 1));
    if (from === target) return src;

    const first = siblings[0];
    const last = siblings[siblings.length - 1];
    const blocks = siblings.map((s) => withTrailingEol(src.slice(s.start, s.subtreeEnd), parsed.eol));
    const [moved] = blocks.splice(from, 1);
    blocks.splice(target, 0, moved);
    return src.slice(0, first.start) + blocks.join("") + src.slice(last.subtreeEnd);
  });
}

export type NewSectionPosition =
  | { after: string }
  | { inside: string }
  | { atEnd: true };

/** Inserts an empty section and returns the new text. */
export function insertSection(
  text: string,
  position: NewSectionPosition,
  title: string,
  level?: number,
): string {
  return rebuild(text, (src, parsed) => {
    let at = src.length;
    let headingLevel = level ?? 2;
    if ("after" in position) {
      const ref = findSection(parsed, position.after);
      at = ref.subtreeEnd;
      headingLevel = level ?? ref.level;
    } else if ("inside" in position) {
      const ref = findSection(parsed, position.inside);
      at = ref.subtreeEnd;
      headingLevel = level ?? Math.min(ref.level + 1, 6);
    }
    const before = withTrailingEol(src.slice(0, at), parsed.eol);
    const block = `${"#".repeat(headingLevel)} ${title.trim()}${parsed.eol}${parsed.eol}`;
    return before + block + src.slice(at);
  });
}

export function duplicateSection(text: string, key: string): string {
  return rebuild(text, (src, parsed) => {
    const section = findSection(parsed, key);
    const block = withTrailingEol(src.slice(section.start, section.subtreeEnd), parsed.eol);
    const copy = block.replace(/^([^\r\n]*?)([ \t]*)(\r?\n)/, (_, heading: string, _ws, nl: string) => {
      return `${heading} (copia)${nl}`;
    });
    const before = withTrailingEol(src.slice(0, section.subtreeEnd), parsed.eol);
    return before + copy + src.slice(section.subtreeEnd);
  });
}
