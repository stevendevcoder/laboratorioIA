import type { Metadata } from "next";
import { KnowledgeView } from "@/features/knowledge/components/knowledge-view";
import { BUILTIN_VARIABLES, builtinVariableValues } from "@/lib/knowledge/variables";
import { getAgentOr404 } from "@/server/agents";
import { db } from "@/server/db";
import { loadKnowledge } from "@/server/knowledge";

export const metadata: Metadata = { title: "Base de conocimiento" };

export default async function KnowledgePage({ params }: PageProps<"/agentes/[agentId]/conocimiento">) {
  const { agentId } = await params;
  const agent = await getAgentOr404(agentId);
  const [{ entries, invalid }, custom] = await Promise.all([
    loadKnowledge(agentId),
    db.variable.findMany({ where: { agentId }, orderBy: { name: "asc" } }),
  ]);
  const values = builtinVariableValues(entries, { now: new Date(), timeZone: agent.timeZone });

  return (
    <KnowledgeView
      agentId={agentId}
      items={entries.map((e) => ({ id: e.id, kind: e.kind, active: e.active, data: e.data as Record<string, unknown> }))}
      invalid={invalid}
      builtins={BUILTIN_VARIABLES.map((b) => ({ ...b, value: values[b.name] ?? "" }))}
      custom={custom.map((v) => ({ id: v.id, name: v.name, value: v.value, description: v.description }))}
    />
  );
}
