import { normalizeEol, type ParsedPrompt } from "./sections";

/** A match as [from, to) offsets in an LF-normalized text. */
export type TextMatch = { from: number; to: number };

/** Upper bound of matches returned; very short queries in a long prompt can match thousands of times. */
export const MAX_MATCHES = 5000;

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Finds every literal occurrence of `query` in `text` (no wildcards, no accent folding).
 * With `matchCase` (the default) the comparison is exact; without it, upper and lower case are equal.
 */
export function findExact(text: string, query: string, options: { matchCase?: boolean; limit?: number } = {}): TextMatch[] {
  if (query === "") return [];
  const limit = options.limit ?? MAX_MATCHES;
  const matches: TextMatch[] = [];
  if (options.matchCase ?? true) {
    for (let at = text.indexOf(query); at !== -1 && matches.length < limit; at = text.indexOf(query, at + query.length)) {
      matches.push({ from: at, to: at + query.length });
    }
    return matches;
  }
  // A regex keeps offsets right where lower-casing would change the string length (e.g. "İ").
  const pattern = new RegExp(escapeRegExp(query), "gi");
  for (let m = pattern.exec(text); m && matches.length < limit; m = pattern.exec(text)) {
    if (m[0].length === 0) {
      pattern.lastIndex += 1;
      continue;
    }
    matches.push({ from: m.index, to: m.index + m[0].length });
  }
  return matches;
}

/** One editable piece of the prompt as shown in the section view, placed in the whole LF document. */
export type PromptSegment = { key: string; offset: number; text: string };

/**
 * Splits the prompt into the texts the section view edits (preamble, then each
 * section's heading and own body, in document order) with their offsets in the
 * LF-normalized document without BOM. Concatenated, the texts are that document.
 */
export function promptSegments(parsed: ParsedPrompt, preambleKey: string): PromptSegment[] {
  const segments: PromptSegment[] = [];
  let offset = 0;
  const push = (key: string, raw: string) => {
    const text = normalizeEol(raw, "\n");
    segments.push({ key, offset, text });
    offset += text.length;
  };
  push(preambleKey, parsed.preamble);
  for (const section of parsed.sections) push(section.key, section.heading + section.body);
  return segments;
}

/** Segment that contains a document offset (binary search; segments are sorted by offset). */
export function segmentAt(segments: PromptSegment[], offset: number): PromptSegment | undefined {
  let lo = 0;
  let hi = segments.length - 1;
  let found: PromptSegment | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].offset <= offset) {
      found = segments[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  // Skip empty segments that share the offset with the next one (an empty preamble, for example).
  if (found && found.text.length === 0) {
    const index = segments.indexOf(found);
    return segments.slice(index + 1).find((s) => s.text.length > 0) ?? found;
  }
  return found;
}

export type LocatedMatch = TextMatch & { key: string; localFrom: number; localTo: number };

/** Adds to each document match the segment (section) it falls in and its offsets inside that segment. */
export function locateMatches(segments: PromptSegment[], matches: TextMatch[]): LocatedMatch[] {
  return matches.flatMap((match) => {
    const segment = segmentAt(segments, match.from);
    if (!segment) return [];
    return [{ ...match, key: segment.key, localFrom: match.from - segment.offset, localTo: match.to - segment.offset }];
  });
}
