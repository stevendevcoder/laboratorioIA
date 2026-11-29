"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calculator, KeyRound, Play, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatCop, formatDateTime, formatNumber, formatUsd } from "@/lib/format";
import { estimateReplayAction, previewTurnsAction, startReplayAction } from "../actions";
import type { ComparatorConversation, ComparatorModel, ComparatorScenario } from "../types";

const LABELS = ["A", "B", "C", "D"];
const EFFORT = { default: "Predeterminado", low: "Bajo", medium: "Medio", high: "Alto" };

type Estimate = {
  turns: number;
  totalTurns: number;
  truncated: boolean;
  estimates: { modelRefId: string; inputTokens: number; outputTokens: number; costUsd: number | null }[];
};

type Props = {
  agentId: string;
  conversations: ComparatorConversation[];
  models: ComparatorModel[];
  sources: Record<string, string>;
  initialConversationId: string | null;
  defaultModelIds: string[];
  copPerUsd: number | null;
};

function scenarioFor(modelRefId: string, source: string): ComparatorScenario {
  // Reasoning models spend part of this budget thinking, so leave room for the visible reply.
  return { source, modelRefId, maxTokens: 4096, temperature: null, effort: "low", disabledSectionKeys: [] };
}

export function NewComparisonForm(props: Props) {
  const router = useRouter();
  const firstConversation = props.conversations.find((c) => c.id === props.initialConversationId) ?? props.conversations[0];
  const [conversationId, setConversationId] = useState(firstConversation?.id ?? "");
  const conversation = props.conversations.find((c) => c.id === conversationId);
  const defaultSource = conversation && props.sources[conversation.source] ? conversation.source : Object.keys(props.sources)[0];

  const [scenarios, setScenarios] = useState<ComparatorScenario[]>(() =>
    props.defaultModelIds.slice(0, 3).map((id) => scenarioFor(id, defaultSource ?? "working")),
  );
  const [turns, setTurns] = useState<string[] | null>(null);
  const [turnLimit, setTurnLimit] = useState<number | null>(null);
  const [blind, setBlind] = useState(false);
  const [title, setTitle] = useState("");
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [pending, startTransition] = useTransition();

  const modelItems = useMemo(() => Object.fromEntries(props.models.map((m) => [m.id, m.label])), [props.models]);
  const conversationItems = useMemo(
    () => Object.fromEntries(props.conversations.map((c) => [c.id, c.title || "Sin título"])),
    [props.conversations],
  );

  useEffect(() => {
    if (!conversationId) return;
    let alive = true;
    previewTurnsAction(conversationId).then((r) => {
      if (!alive) return;
      if (r.ok) setTurns(r.data);
      else toast.error(r.error);
    });
    return () => {
      alive = false;
    };
  }, [conversationId]);

  function input() {
    return { agentId: props.agentId, conversationId, scenarios, turnLimit, blind, title };
  }

  function change(fn: () => void) {
    fn();
    setEstimate(null);
  }

  function updateScenario(index: number, patch: Partial<ComparatorScenario>) {
    change(() => setScenarios((list) => list.map((s, i) => (i === index ? { ...s, ...patch } : s))));
  }

  function addScenario() {
    const used = new Set(scenarios.map((s) => s.modelRefId));
    const next = props.models.find((m) => m.hasKey && !used.has(m.id)) ?? props.models[0];
    if (!next) return;
    change(() => setScenarios((list) => [...list, scenarioFor(next.id, defaultSource ?? "working")]));
  }

  function calculate() {
    startTransition(async () => {
      const result = await estimateReplayAction(input());
      if (result.ok) setEstimate(result.data);
      else toast.error(result.error);
    });
  }

  function run() {
    startTransition(async () => {
      const result = await startReplayAction(input());
      if (!result.ok) return void toast.error(result.error);
      toast.success("Comparación iniciada. Las respuestas aparecen a medida que llegan.");
      router.push(`/agentes/${props.agentId}/comparador/${result.data.id}`);
    });
  }

  if (props.conversations.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        Primero crea una conversación de ejemplo en el Playground. Luego vuelve aquí para reproducirla con varios modelos.
      </div>
    );
  }

  const totalEstimate = estimate?.estimates.reduce<number | null>((sum, e) => (sum === null || e.costUsd === null ? null : sum + e.costUsd), 0);
  const turnCount = turns ? Math.min(turns.length, turnLimit ?? turns.length) : 0;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-2">
          <Label>Conversación de ejemplo</Label>
          <Select value={conversationId} items={conversationItems} onValueChange={(v) => v && change(() => { setConversationId(v); setTurns(null); setTurnLimit(null); })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {props.conversations.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.title || "Sin título"} · {formatDateTime(c.updatedAt)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Se reproducen los mensajes del cliente de la rama visible. Cada escenario responde con su propio historial.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="turn-limit">Turnos a reproducir</Label>
            <Input
              id="turn-limit"
              type="number"
              min={1}
              max={turns?.length ?? 40}
              value={turnLimit ?? turns?.length ?? ""}
              onChange={(e) => change(() => setTurnLimit(e.target.value ? Math.max(1, Number(e.target.value)) : null))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cmp-title">Nombre (opcional)</Label>
            <Input id="cmp-title" value={title} placeholder={conversation?.title || "Comparación"} onChange={(e) => setTitle(e.target.value)} />
          </div>
        </div>
      </div>

      {turns && (
        <details className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            {turnCount} de {turns.length} mensajes del cliente se enviarán
          </summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            {turns.slice(0, turnCount).map((t, i) => (
              <li key={i} className="line-clamp-2 whitespace-pre-wrap">
                {t}
              </li>
            ))}
          </ol>
        </details>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {scenarios.map((s, i) => {
          const model = props.models.find((m) => m.id === s.modelRefId);
          const est = estimate?.estimates[i];
          return (
            <div key={i} className="space-y-3 rounded-xl p-3 ring-1 ring-foreground/10">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Escenario {LABELS[i]}</span>
                {scenarios.length > 2 && (
                  <Button variant="ghost" size="icon-xs" aria-label="Quitar escenario" onClick={() => change(() => setScenarios((l) => l.filter((_, j) => j !== i)))}>
                    <X />
                  </Button>
                )}
              </div>
              <div className="space-y-1.5">
                <Label>Modelo</Label>
                <Select value={s.modelRefId} items={modelItems} onValueChange={(v) => v && updateScenario(i, { modelRefId: v, temperature: null, effort: null })}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Elige un modelo" />
                  </SelectTrigger>
                  <SelectContent>
                    {props.models.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {model && !model.hasKey && (
                  <p className="flex items-center gap-1 text-xs text-destructive">
                    <KeyRound className="size-3.5" /> Falta la API key (Ajustes).
                  </p>
                )}
                {model?.inputPerMTok != null && (
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    US$ {model.inputPerMTok} entrada · US$ {model.outputPerMTok} salida por millón de tokens
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label>Prompt</Label>
                <Select value={s.source} items={props.sources} onValueChange={(v) => v && updateScenario(i, { source: v })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(props.sources).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label>Máx. tokens</Label>
                  <Input
                    type="number"
                    min={1}
                    value={s.maxTokens}
                    onChange={(e) => updateScenario(i, { maxTokens: Math.max(1, Number(e.target.value) || 1) })}
                  />
                </div>
                {model?.supportsTemperature ? (
                  <div className="space-y-1.5">
                    <Label>Temperatura</Label>
                    <Input
                      type="number"
                      min={0}
                      max={2}
                      step={0.1}
                      placeholder="Predet."
                      value={s.temperature ?? ""}
                      onChange={(e) => updateScenario(i, { temperature: e.target.value === "" ? null : Number(e.target.value) })}
                    />
                  </div>
                ) : (model?.providerKind === "OPENAI" || model?.providerKind === "ANTHROPIC") ? (
                  <div className="space-y-1.5">
                    <Label>Esfuerzo</Label>
                    <Select
                      value={s.effort ?? "default"}
                      items={EFFORT}
                      onValueChange={(v) => updateScenario(i, { effort: v === "default" || !v ? null : (v as "low" | "medium" | "high") })}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(EFFORT).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
              </div>
              {est && (
                <p className="rounded-md bg-muted px-2 py-1 text-xs tabular-nums">
                  ≈ {formatNumber(est.inputTokens)} entrada · {formatNumber(est.outputTokens)} salida ·{" "}
                  <strong>{est.costUsd === null ? "sin precio" : formatUsd(est.costUsd)}</strong>
                  {est.costUsd !== null && props.copPerUsd ? ` · ${formatCop(est.costUsd * props.copPerUsd)}` : ""}
                </p>
              )}
            </div>
          );
        })}
        {scenarios.length < 4 && (
          <button
            type="button"
            onClick={addScenario}
            className="flex min-h-40 items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground hover:bg-muted"
          >
            <Plus className="size-4" /> Añadir escenario
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={blind} onCheckedChange={(v) => setBlind(v)} />
          Modo ciego (oculta los modelos hasta que votes)
        </label>
        <div className="ml-auto flex items-center gap-2">
          {estimate && (
            <span className="text-sm tabular-nums">
              Total ≈ <strong>{totalEstimate === null || totalEstimate === undefined ? "sin precio en algún modelo" : formatUsd(totalEstimate)}</strong>
              {totalEstimate != null && props.copPerUsd ? ` · ${formatCop(totalEstimate * props.copPerUsd)}` : ""}
            </span>
          )}
          <Button variant="outline" onClick={calculate} disabled={pending || !conversationId}>
            <Calculator /> Calcular costo
          </Button>
          <Button onClick={run} disabled={pending || !estimate}>
            <Play /> Ejecutar comparación
          </Button>
        </div>
      </div>
      {estimate && (
        <p className="text-right text-xs text-muted-foreground">
          Estimación aproximada sin contar la caché de prompts, que suele bajar el costo real.
          {estimate.truncated && ` Solo se reproducirán ${estimate.turns} de ${estimate.totalTurns} turnos.`}
        </p>
      )}
      {!estimate && <p className="text-right text-xs text-muted-foreground">Calcula el costo antes de ejecutar.</p>}
    </div>
  );
}
