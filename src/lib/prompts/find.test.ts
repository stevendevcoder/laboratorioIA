import { describe, expect, it } from "vitest";
import { findExact, locateMatches, promptSegments, segmentAt } from "./find";
import { normalizeEol, parsePrompt } from "./sections";

const PRE = "__preamble";

describe("findExact", () => {
  it("finds literal, case-sensitive matches by default", () => {
    expect(findExact("Hola hola HOLA", "hola")).toEqual([{ from: 5, to: 9 }]);
  });

  it("ignores case when asked", () => {
    expect(findExact("Hola hola HOLA", "hola", { matchCase: false }).map((m) => m.from)).toEqual([0, 5, 10]);
  });

  it("treats regex characters literally", () => {
    expect(findExact("precio (USD) $10.5 o $1005", "$10.5")).toEqual([{ from: 13, to: 18 }]);
    expect(findExact("a.b axb", "a.b", { matchCase: false })).toEqual([{ from: 0, to: 3 }]);
  });

  it("does not overlap matches and respects the limit", () => {
    expect(findExact("aaaa", "aa")).toEqual([
      { from: 0, to: 2 },
      { from: 2, to: 4 },
    ]);
    expect(findExact("a a a a", "a", { limit: 2 })).toHaveLength(2);
  });

  it("returns nothing for an empty query", () => {
    expect(findExact("texto", "")).toEqual([]);
  });
});

describe("promptSegments", () => {
  it("concatenates to the LF document without BOM", () => {
    const raw = "﻿Intro\r\n\r\n# Uno\r\ntexto uno\r\n## Dos\r\ntexto dos\r\n# Tres\r\nfin";
    const segments = promptSegments(parsePrompt(raw), PRE);
    expect(segments.map((s) => s.text).join("")).toBe(normalizeEol(raw.slice(1), "\n"));
    expect(segments[0].key).toBe(PRE);
    expect(segments.slice(1).map((s) => s.text.split("\n")[0])).toEqual(["# Uno", "## Dos", "# Tres"]);
  });

  it("locates matches inside their section", () => {
    const doc = "# Uno\nbuscar aquí\n# Dos\nnada\n# Tres\notra vez buscar";
    const parsed = parsePrompt(doc);
    const segments = promptSegments(parsed, PRE);
    const located = locateMatches(segments, findExact(doc, "buscar"));
    const titles = located.map((m) => parsed.sections.find((s) => s.key === m.key)?.title);
    expect(titles).toEqual(["Uno", "Tres"]);
    for (const m of located) {
      const segment = segments.find((s) => s.key === m.key)!;
      expect(segment.text.slice(m.localFrom, m.localTo)).toBe("buscar");
    }
  });

  it("skips an empty preamble when locating offset 0", () => {
    const segments = promptSegments(parsePrompt("# Uno\nhola"), PRE);
    expect(segmentAt(segments, 0)?.key).not.toBe(PRE);
  });
});
