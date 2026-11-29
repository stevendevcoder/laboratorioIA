import type { Metadata } from "next";
import { VersionsView } from "@/features/prompt/components/versions-view";
import { diffPromptSections } from "@/lib/prompts/diff";
import { getAgentOr404 } from "@/server/agents";
import { db } from "@/server/db";
import { readPromptFile } from "@/server/prompt-files";

export const metadata: Metadata = { title: "Versiones" };

export default async function VersionsPage({ params, searchParams }: PageProps<"/agentes/[agentId]/versiones">) {
  const { agentId } = await params;
  const query = await searchParams;
  const agent = await getAgentOr404(agentId);
  const versions = await db.promptVersion.findMany({
    where: { agentId },
    orderBy: { number: "desc" },
    select: { id: true, number: true, status: true, changeNote: true, createdAt: true },
  });

  let working: string | null = null;
  if (agent.promptFile) {
    working = await readPromptFile(agent.promptFile).then((f) => f.content, () => null);
  }

  async function load(ref: string) {
    if (ref === "working") return working === null ? null : { content: working, label: "copia de trabajo" };
    const version = await db.promptVersion.findFirst({ where: { id: ref, agentId }, select: { content: true, number: true } });
    return version ? { content: version.content, label: `v${version.number}` } : null;
  }

  const pick = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
  const aRef = pick(query.a) ?? versions[0]?.id;
  const bRef = pick(query.b) ?? (working !== null ? "working" : undefined);

  let compare = null;
  if (aRef && bRef) {
    const [a, b] = await Promise.all([load(aRef), load(bRef)]);
    if (a && b) compare = { a: aRef, b: bRef, aLabel: a.label, bLabel: b.label, diff: diffPromptSections(a.content, b.content) };
  }

  return (
    <VersionsView
      agentId={agentId}
      hasWorkingFile={working !== null}
      baseVersionId={agent.baseVersionId}
      versions={versions.map((v) => ({ ...v, createdAt: v.createdAt.toISOString() }))}
      compare={compare}
    />
  );
}
