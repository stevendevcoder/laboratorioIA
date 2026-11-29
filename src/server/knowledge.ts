import "server-only";
import { parseKnowledgeData, type KnowledgeEntry, type KnowledgeKind } from "@/lib/knowledge/schema";
import { builtinVariableValues, knownPrices } from "@/lib/knowledge/variables";
import { db } from "./db";

export type InvalidKnowledgeRow = { id: string; kind: KnowledgeKind; error: string };

export async function loadKnowledge(agentId: string): Promise<{ entries: KnowledgeEntry[]; invalid: InvalidKnowledgeRow[] }> {
  const rows = await db.knowledgeItem.findMany({ where: { agentId }, orderBy: [{ kind: "asc" }, { position: "asc" }] });
  const entries: KnowledgeEntry[] = [];
  const invalid: InvalidKnowledgeRow[] = [];
  for (const row of rows) {
    const parsed = parseKnowledgeData(row.kind, row.data);
    if (parsed.success) {
      entries.push({ id: row.id, kind: row.kind, active: row.active, position: row.position, data: parsed.data } as KnowledgeEntry);
    } else {
      invalid.push({ id: row.id, kind: row.kind, error: parsed.error.issues[0]?.message ?? "Datos no válidos" });
    }
  }
  return { entries, invalid };
}

/** All variable values for an agent: built-ins from the knowledge base plus custom ones. */
export async function loadVariableValues(agentId: string, timeZone: string): Promise<Record<string, string>> {
  const [{ entries }, custom] = await Promise.all([
    loadKnowledge(agentId),
    db.variable.findMany({ where: { agentId } }),
  ]);
  return {
    ...builtinVariableValues(entries, { now: new Date(), timeZone }),
    ...Object.fromEntries(custom.map((v) => [v.name, v.value])),
  };
}

export async function loadKnownPrices(agentId: string): Promise<number[]> {
  const { entries } = await loadKnowledge(agentId);
  return knownPrices(entries);
}
