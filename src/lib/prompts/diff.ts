import { parsePrompt } from "./sections";

export type SectionChangeStatus = "added" | "removed" | "modified" | "unchanged";

export type SectionChange = {
  key: string;
  title: string;
  level: number;
  status: SectionChangeStatus;
  before: string;
  after: string;
};

export type PromptDiff = {
  preamble: { status: SectionChangeStatus; before: string; after: string };
  sections: SectionChange[];
  /** True when the same sections exist but their order changed. */
  reordered: boolean;
  counts: Record<SectionChangeStatus, number>;
};

const normalize = (s: string) => s.replace(/\r\n/g, "\n");

/**
 * Section-aware comparison: sections are matched by key (heading path), so a
 * 1500-line prompt is reviewed as a short list of changed sections.
 */
export function diffPromptSections(beforeText: string, afterText: string): PromptDiff {
  const before = parsePrompt(beforeText);
  const after = parsePrompt(afterText);
  const beforeByKey = new Map(before.sections.map((s) => [s.key, s]));
  const afterKeys = new Set(after.sections.map((s) => s.key));

  const sections: SectionChange[] = [];
  for (const section of after.sections) {
    const old = beforeByKey.get(section.key);
    const afterContent = normalize(section.heading + section.body);
    if (!old) {
      sections.push({ key: section.key, title: section.title, level: section.level, status: "added", before: "", after: afterContent });
      continue;
    }
    const beforeContent = normalize(old.heading + old.body);
    sections.push({
      key: section.key,
      title: section.title,
      level: section.level,
      status: beforeContent === afterContent ? "unchanged" : "modified",
      before: beforeContent,
      after: afterContent,
    });
  }

  // Removed sections are placed after the section that preceded them in the old text.
  before.sections.forEach((section, index) => {
    if (afterKeys.has(section.key)) return;
    const removed: SectionChange = {
      key: section.key,
      title: section.title,
      level: section.level,
      status: "removed",
      before: normalize(section.heading + section.body),
      after: "",
    };
    const previousKey = before.sections[index - 1]?.key;
    const at = previousKey ? sections.findIndex((s) => s.key === previousKey) : -1;
    sections.splice(at + 1, 0, removed);
  });

  const commonBefore = before.sections.map((s) => s.key).filter((k) => afterKeys.has(k));
  const commonAfter = after.sections.map((s) => s.key).filter((k) => beforeByKey.has(k));
  const reordered = commonBefore.some((key, i) => key !== commonAfter[i]);

  const preBefore = normalize(before.preamble);
  const preAfter = normalize(after.preamble);
  const preambleStatus: SectionChangeStatus =
    preBefore === preAfter ? "unchanged" : !preBefore ? "added" : !preAfter ? "removed" : "modified";

  const counts = { added: 0, removed: 0, modified: 0, unchanged: 0 };
  for (const s of sections) counts[s.status] += 1;
  if (preambleStatus !== "unchanged") counts[preambleStatus] += 1;

  return { preamble: { status: preambleStatus, before: preBefore, after: preAfter }, sections, reordered, counts };
}
