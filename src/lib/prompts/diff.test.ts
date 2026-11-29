import { describe, expect, it } from "vitest";
import { diffPromptSections } from "./diff";

const v1 = "Intro\n## A\nuno\n## B\ndos\n## C\ntres\n";

describe("diffPromptSections", () => {
  it("reports no changes for identical text, even with different line endings", () => {
    const diff = diffPromptSections(v1, v1.replace(/\n/g, "\r\n"));
    expect(diff.counts).toEqual({ added: 0, removed: 0, modified: 0, unchanged: 3 });
    expect(diff.reordered).toBe(false);
  });

  it("classifies added, removed and modified sections", () => {
    const v2 = "Intro nueva\n## A\nuno cambiado\n## C\ntres\n## D\ncuatro\n";
    const diff = diffPromptSections(v1, v2);
    expect(diff.sections.map((s) => [s.key, s.status])).toEqual([
      ["a", "modified"],
      ["b", "removed"],
      ["c", "unchanged"],
      ["d", "added"],
    ]);
    expect(diff.preamble.status).toBe("modified");
    expect(diff.counts).toEqual({ added: 1, removed: 1, modified: 2, unchanged: 1 });
  });

  it("detects reordering", () => {
    const diff = diffPromptSections(v1, "Intro\n## B\ndos\n## A\nuno\n## C\ntres\n");
    expect(diff.reordered).toBe(true);
    expect(diff.counts.modified).toBe(0);
  });
});
