"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EyeOff, MessagesSquare, RotateCw, Trash2, TriangleAlert, Trophy } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatCop, formatMs, formatNumber, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ComparisonEntryView, ComparisonTurnView, ComparisonView } from "@/server/comparisons";
import type { StoredParsed } from "@/server/conversations";
import { ConfirmDialog } from "@/features/prompt/components/workspace-dialogs";
import { BubbleView, TypingBubble } from "@/features/playground/components/message-list";
import { StructuredPopover } from "@/features/playground/components/structured-popover";
import { InspectPromptDialog } from "@/features/playground/components/playground-dialogs";
import { clearVoteAction, deleteComparisonAction, getComparisonAction, resumeComparisonAction, voteAction } from "../actions";

const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  PENDING: { label: "En cola", variant: "outline" },
  RUNNING: { label: "Ejecutando", variant: "secondary" },
  COMPLETED: { label: "Terminada", variant: "default" },
  FAILED: { label: "Falló", variant: "destructive" },
  CANCELLED: { label: "Cancelada", variant: "outline" },
};

const GRID_COLS: Record<number, string> = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-2 xl:grid-cols-3",
  4: "md:grid-cols-2 xl:grid-cols-4",
  5: "md:grid-cols-3 xl:grid-cols-5",
};

const EFFORT_LABEL = { low: "esfuerzo bajo", medium: "esfuerzo medio", high: "esfuerzo alto" } as const;

function ReplyBody({ parsed, content }: { parsed: StoredParsed | null; content: string }) {
  const bubbles = parsed?.bubbles ?? (content ? [{ kind: "text" as const, content }] : []);
  const failed = parsed?.checks?.filter((c) => !c.passed) ?? [];
  return (
    <div className="flex flex-col items-start gap-1.5">
      {bubbles.length === 0 && <p className="text-xs text-muted-foreground italic">Sin mensajes en este turno.</p>}
      {bubbles.map((b, i) => (
        <BubbleView key={i} bubble={b} />
      ))}
      {parsed?.quickReplies && parsed.quickReplies.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {parsed.quickReplies.map((r) => (
            <span key={r} className="rounded-full border px-2 py-0.5 text-xs">
              {r}
            </span>
          ))}
        </div>
      )}
      {(parsed?.error || parsed?.notice) && (
        <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
          <TriangleAlert className="size-3.5 shrink-0" /> {[parsed.error, parsed.notice].filter(Boolean).join(" ")}
        </p>
      )}
      {failed.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {failed.map((c) => (
            <span key={c.id} className="rounded bg-red-500/10 px-1.5 py-0.5 text-[11px] text-red-700 dark:text-red-400">
              Incumple: {c.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function TurnCell({
  turn,
  entry,
  waiting,
  copPerUsd,
  onInspect,
}: {
  turn: ComparisonTurnView | undefined;
  entry: ComparisonEntryView;
  waiting: boolean;
  copPerUsd: number | null;
  onInspect: (id: string) => void;
}) {
  if (!turn) {
    return (
      <div className="rounded-xl bg-background p-3 ring-1 ring-foreground/10">
        {waiting ? <TypingBubble /> : <p className="text-xs text-muted-foreground">{entry.status === "FAILED" ? "No se generó (el escenario se detuvo)." : "Pendiente."}</p>}
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-xl bg-background p-3 ring-1 ring-foreground/10">
      {turn.error ? (
        <p className="flex items-start gap-1 text-xs text-destructive">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {turn.error}
        </p>
      ) : (
        <ReplyBody parsed={turn.parsed} content={turn.content} />
      )}
      <div className="flex items-center gap-1">
        {turn.llm && (
          <p className="min-w-0 flex-1 text-[11px] text-muted-foreground tabular-nums">
            {formatNumber(turn.llm.inputTokens + turn.llm.cacheReadTokens + turn.llm.cacheWriteTokens)} →{" "}
            {formatNumber(turn.llm.outputTokens)} tok · {formatMs(turn.llm.latencyMs)} ·{" "}
            {turn.llm.costUsd === null ? "sin precio" : `${formatUsd(turn.llm.costUsd)}${copPerUsd ? ` · ${formatCop(turn.llm.costUsd * copPerUsd)}` : ""}`}
          </p>
        )}
        {!turn.error && <StructuredPopover parsed={turn.parsed} />}
        {turn.renderedPromptId && (
          <Button variant="ghost" size="xs" onClick={() => onInspect(turn.renderedPromptId!)}>
            Prompt
          </Button>
        )}
      </div>
    </div>
  );
}

export function ComparisonResults({ agentId, initial, copPerUsd }: { agentId: string; initial: ComparisonView; copPerUsd: number | null }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [showOriginal, setShowOriginal] = useState(false);
  const [note, setNote] = useState(initial.vote?.note ?? "");
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const active = (view.status === "RUNNING" || view.status === "PENDING") && !view.interrupted;

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(async () => {
      const result = await getComparisonAction(view.id);
      if (result.ok) setView(result.data);
    }, 2500);
    return () => clearInterval(timer);
  }, [active, view.id]);

  const hidden = view.blind && !view.vote;
  const name = (e: ComparisonEntryView) => (hidden ? `Escenario ${e.label}` : e.modelName);
  const canResume = !active && (view.interrupted || view.entries.some((e) => e.status === "FAILED" || e.turns.length < view.turns.length));
  const done = view.entries.reduce((sum, e) => sum + e.turns.filter((t) => !t.error).length, 0);
  const total = view.entries.length * view.turns.length;
  const columns = view.entries.length + (showOriginal ? 1 : 0);

  function vote(entryId: string) {
    startTransition(async () => {
      const result = await voteAction({ comparisonId: view.id, entryId, note });
      if (result.ok) setView(result.data);
      else toast.error(result.error);
    });
  }

  function clearVote() {
    startTransition(async () => {
      const result = await clearVoteAction(view.id);
      if (result.ok) setView(result.data);
      else toast.error(result.error);
    });
  }

  function resume() {
    startTransition(async () => {
      const result = await resumeComparisonAction(view.id);
      if (!result.ok) return void toast.error(result.error);
      setView((v) => ({ ...v, status: "RUNNING", interrupted: false }));
    });
  }

  function remove() {
    setConfirmDelete(false);
    startTransition(async () => {
      const result = await deleteComparisonAction(view.id);
      if (!result.ok) return void toast.error(result.error);
      router.push(`/agentes/${agentId}/comparador`);
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 truncate text-lg font-semibold">{view.title || "Comparación"}</h2>
        <Badge variant={STATUS[view.status]?.variant ?? "outline"}>{view.interrupted ? "Interrumpida" : (STATUS[view.status]?.label ?? view.status)}</Badge>
        {view.blind && (
          <Badge variant="outline">
            <EyeOff /> Ciego
          </Badge>
        )}
        <span className="text-sm text-muted-foreground tabular-nums">
          {done}/{total} respuestas
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={showOriginal} onCheckedChange={(v) => setShowOriginal(v)} /> Respuesta original
          </label>
          {view.sourceConversationId && (
            <Button variant="outline" size="sm" render={<Link href={`/agentes/${agentId}/playground?c=${view.sourceConversationId}`} />}>
              <MessagesSquare /> Chat original
            </Button>
          )}
          {canResume && (
            <Button variant="outline" size="sm" onClick={resume} disabled={pending}>
              <RotateCw /> {view.interrupted ? "Reanudar" : "Reintentar fallidos"}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} disabled={pending || active}>
            <Trash2 /> Eliminar
          </Button>
        </div>
      </div>

      <div className={cn("grid gap-3", GRID_COLS[view.entries.length])}>
        {view.entries.map((e) => {
          const winner = view.vote?.entryId === e.id;
          return (
            <div key={e.id} className={cn("space-y-2 rounded-xl p-3 ring-1 ring-foreground/10", winner && "bg-primary/5 ring-2 ring-primary")}>
              <div className="flex items-start gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{e.label}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{name(e)}</p>
                  {!hidden && (
                    <p className="text-xs text-muted-foreground">
                      {e.sourceLabel} · máx. {formatNumber(e.params.maxTokens)}
                      {e.params.effort ? ` · ${EFFORT_LABEL[e.params.effort]}` : ""}
                      {e.params.temperature !== null ? ` · temp. ${e.params.temperature}` : ""}
                    </p>
                  )}
                </div>
                {winner && <Trophy className="size-4 text-primary" />}
              </div>
              <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs tabular-nums">
                <dt className="text-muted-foreground">Costo total</dt>
                <dd className="text-right font-medium">
                  {formatUsd(e.totals.costUsd)}
                  {e.totals.unpriced && " *"}
                </dd>
                {copPerUsd && (
                  <>
                    <dt className="text-muted-foreground">En pesos</dt>
                    <dd className="text-right">{formatCop(e.totals.costUsd * copPerUsd)}</dd>
                  </>
                )}
                <dt className="text-muted-foreground">Tokens</dt>
                <dd className="text-right">
                  {formatNumber(e.totals.inputTokens)} → {formatNumber(e.totals.outputTokens)}
                </dd>
                <dt className="text-muted-foreground">Latencia media</dt>
                <dd className="text-right">{e.totals.avgLatencyMs === null ? "—" : formatMs(e.totals.avgLatencyMs)}</dd>
                <dt className="text-muted-foreground">Reglas incumplidas</dt>
                <dd className={cn("text-right", e.totals.failedChecks > 0 && "text-red-700 dark:text-red-400")}>{e.totals.failedChecks}</dd>
                <dt className="text-muted-foreground">Formato inválido</dt>
                <dd className={cn("text-right", e.totals.formatErrors > 0 && "text-amber-700 dark:text-amber-400")}>{e.totals.formatErrors}</dd>
              </dl>
              {e.error && <p className="text-xs text-destructive">{e.error}</p>}
              {e.totals.unpriced && <p className="text-[11px] text-muted-foreground">* Algunas llamadas sin precio registrado.</p>}
              <Button size="sm" variant={winner ? "default" : "outline"} className="w-full" disabled={pending || active} onClick={() => vote(e.id)}>
                <Trophy /> {winner ? "Elegido como el mejor" : "Elegir como el mejor"}
              </Button>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xl" placeholder="Nota del voto (opcional): por qué ganó, qué falló en los demás…" value={note} onChange={(e) => setNote(e.target.value)} />
        {view.vote && (
          <Button variant="ghost" size="sm" onClick={clearVote} disabled={pending}>
            Quitar voto
          </Button>
        )}
      </div>

      <div className="space-y-6">
        {view.turns.map((turn, index) => (
          <section key={index} className="space-y-2">
            <div className="flex items-end gap-3">
              <span className="pb-2 text-xs font-medium text-muted-foreground">Turno {index + 1}</span>
              <div className="ml-auto w-fit max-w-[70%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                {turn.user}
              </div>
            </div>
            <div className={cn("grid gap-3 rounded-xl bg-muted/40 p-2", GRID_COLS[columns])}>
              {showOriginal && (
                <div className="space-y-2 rounded-xl border border-dashed p-3">
                  <p className="text-xs font-medium text-muted-foreground">Original</p>
                  {turn.originalText === null ? (
                    <p className="text-xs text-muted-foreground">Sin respuesta en el chat original.</p>
                  ) : (
                    <>
                      <ReplyBody parsed={turn.original} content={turn.originalText} />
                      <StructuredPopover parsed={turn.original} />
                    </>
                  )}
                </div>
              )}
              {view.entries.map((e) => {
                const t = e.turns.find((x) => x.index === index);
                const waiting = active && !t && e.status !== "FAILED" && e.turns.length === index;
                return (
                  <div key={e.id} className="space-y-1">
                    <p className="px-1 text-xs font-medium text-muted-foreground">
                      {e.label} · {name(e)}
                    </p>
                    <TurnCell turn={t} entry={e} waiting={waiting} copPerUsd={copPerUsd} onInspect={setInspectId} />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <InspectPromptDialog renderedPromptId={inspectId} onClose={() => setInspectId(null)} />
      <ConfirmDialog
        open={confirmDelete}
        title="¿Eliminar la comparación?"
        description="Se borran sus respuestas y el voto. El registro de costos se conserva."
        confirmLabel="Eliminar"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={remove}
      />
    </div>
  );
}
