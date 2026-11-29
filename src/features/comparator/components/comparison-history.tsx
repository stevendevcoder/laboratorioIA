import Link from "next/link";
import { Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatCop, formatDateTime, formatMs, formatUsd } from "@/lib/format";
import type { RankingRow } from "@/server/comparisons";
import type { ComparisonListItem } from "../types";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "En cola",
  RUNNING: "Ejecutando",
  COMPLETED: "Terminada",
  FAILED: "Falló",
  CANCELLED: "Cancelada",
};

export function ComparisonHistory({ agentId, items }: { agentId: string; items: ComparisonListItem[] }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Todavía no hay comparaciones.</p>;
  return (
    <ul className="divide-y rounded-xl ring-1 ring-foreground/10">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={`/agentes/${agentId}/comparador/${c.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm hover:bg-muted">
            <span className="min-w-0 flex-1 truncate font-medium">{c.title || "Comparación"}</span>
            <span className="text-xs text-muted-foreground">{c.turns} turnos · {c.models.join(" vs ")}</span>
            {c.winner && (
              <span className="flex items-center gap-1 text-xs text-primary">
                <Trophy className="size-3.5" /> {c.winner}
              </span>
            )}
            <Badge variant={c.status === "FAILED" ? "destructive" : "outline"}>{c.interrupted ? "Interrumpida" : STATUS_LABEL[c.status]}</Badge>
            <span className="text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ModelRanking({ rows, copPerUsd }: { rows: RankingRow[]; copPerUsd: number | null }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">El ranking aparece cuando terminas una comparación.</p>;
  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="px-3 py-2 font-medium">Modelo</th>
            <th className="px-3 py-2 text-right font-medium">Victorias</th>
            <th className="px-3 py-2 text-right font-medium">Costo por turno</th>
            <th className="px-3 py-2 text-right font-medium">Latencia media</th>
            <th className="px-3 py-2 text-right font-medium">Reglas incumplidas por turno</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((r) => (
            <tr key={r.modelRefId} className="border-b last:border-0">
              <td className="px-3 py-2 font-medium">{r.modelName}</td>
              <td className="px-3 py-2 text-right">
                {r.wins} de {r.comparisons}
              </td>
              <td className="px-3 py-2 text-right">
                {r.avgCostPerTurnUsd === null ? "—" : formatUsd(r.avgCostPerTurnUsd)}
                {r.avgCostPerTurnUsd !== null && copPerUsd ? <span className="block text-xs text-muted-foreground">{formatCop(r.avgCostPerTurnUsd * copPerUsd)}</span> : null}
              </td>
              <td className="px-3 py-2 text-right">{r.avgLatencyMs === null ? "—" : formatMs(r.avgLatencyMs)}</td>
              <td className="px-3 py-2 text-right">{r.failedChecksPerTurn.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
