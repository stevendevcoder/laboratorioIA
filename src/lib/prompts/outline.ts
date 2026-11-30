import type { SectionChangeStatus } from "./diff";
import type { LintIssue, LintSeverity } from "./lint";
import type { ParsedPrompt } from "./sections";

export type OutlineNode = {
  key: string;
  title: string;
  level: number;
  line: number;
  parentKey: string | null;
  childKeys: string[];
  ownTokens: number;
  subtreeTokens: number;
  issueCount: number;
  worstSeverity: LintSeverity | null;
  change: SectionChangeStatus | null;
};

export type Outline = {
  nodes: Record<string, OutlineNode>;
  rootKeys: string[];
  preambleTokens: number;
  totalTokens: number;
};

const SEVERITY_RANK: Record<LintSeverity, number> = { info: 0, warning: 1, error: 2 };

export function buildOutline(
  parsed: ParsedPrompt,
  countTokens: (text: string) => number,
  issues: LintIssue[] = [],
  changes: Record<string, SectionChangeStatus> = {},
): Outline {
  const nodes: Record<string, OutlineNode> = {};
  for (const s of parsed.sections) {
    nodes[s.key] = {
      key: s.key,
      title: s.title || "(sin título)",
      level: s.level,
      line: s.line,
      parentKey: s.parentKey,
      childKeys: s.childKeys,
      ownTokens: countTokens(s.heading + s.body),
      subtreeTokens: 0,
      issueCount: 0,
      worstSeverity: null,
      change: changes[s.key] ?? null,
    };
  }
  for (const issue of issues) {
    const node = issue.sectionKey ? nodes[issue.sectionKey] : undefined;
    if (!node) continue;
    node.issueCount += 1;
    if (!node.worstSeverity || SEVERITY_RANK[issue.severity] > SEVERITY_RANK[node.worstSeverity]) {
      node.worstSeverity = issue.severity;
    }
  }
  // Sections are in document order, so children always come after their parent.
  for (const s of [...parsed.sections].reverse()) {
    const node = nodes[s.key];
    node.subtreeTokens = node.ownTokens + node.childKeys.reduce((sum, k) => sum + nodes[k].subtreeTokens, 0);
  }
  const preambleTokens = countTokens(parsed.preamble);
  const totalTokens = preambleTokens + parsed.rootKeys.reduce((sum, k) => sum + nodes[k].subtreeTokens, 0);
  return { nodes, rootKeys: parsed.rootKeys, preambleTokens, totalTokens };
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Keys to show for a search: sections whose title (or, with scope "all", text)
 * matches, ignoring case and accents, plus their ancestors so the tree stays
 * navigable. Returns null when there is no query.
 */
export function searchOutline(parsed: ParsedPrompt, query: string, scope: "all" | "titles" = "all"): Set<string> | null {
  const q = fold(query.trim());
  if (!q) return null;
  const parentOf = new Map(parsed.sections.map((s) => [s.key, s.parentKey]));
  const visible = new Set<string>();
  for (const s of parsed.sections) {
    if (!fold(s.title).includes(q) && (scope === "titles" || !fold(s.body).includes(q))) continue;
    let key: string | null = s.key;
    while (key && !visible.has(key)) {
      visible.add(key);
      key = parentOf.get(key) ?? null;
    }
  }
  return visible;
}
