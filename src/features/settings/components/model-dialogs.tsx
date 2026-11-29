"use client";

import { useState, useTransition, type ReactElement } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ProviderKindName } from "@/lib/labels";
import { createModelAction, importModelsAction, listRemoteModelsAction, savePricingAction, updateModelAction } from "../actions";

export type ModelRow = {
  id: string;
  modelId: string;
  displayName: string;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  supportsTemperature: boolean;
  active: boolean;
  notes: string;
  prices: {
    minPromptTokens: number;
    inputPerMTok: number;
    outputPerMTok: number;
    cacheReadPerMTok: number | null;
    cacheWritePerMTok: number | null;
    sourceUrl: string;
    verifiedAt: string;
  }[];
};

const toInt = (v: string) => (v.trim() === "" ? null : Math.round(Number(v.replace(/[.\s]/g, ""))));
const toNum = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

export function ModelDialog({ kind, model, trigger }: { kind: ProviderKindName; model?: ModelRow; trigger: ReactElement }) {
  const [open, setOpen] = useState(false);
  const [modelId, setModelId] = useState(model?.modelId ?? "");
  const [displayName, setDisplayName] = useState(model?.displayName ?? "");
  const [context, setContext] = useState(model?.contextWindow?.toString() ?? "");
  const [maxOut, setMaxOut] = useState(model?.maxOutputTokens?.toString() ?? "");
  const [temperature, setTemperature] = useState(model?.supportsTemperature ?? false);
  const [notes, setNotes] = useState(model?.notes ?? "");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const fields = {
      displayName: displayName || modelId,
      contextWindow: toInt(context),
      maxOutputTokens: toInt(maxOut),
      supportsTemperature: temperature,
      active: model?.active ?? true,
      notes,
    };
    startTransition(async () => {
      const result = model
        ? await updateModelAction({ modelRefId: model.id, ...fields })
        : await createModelAction({ kind, modelId, ...fields });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Modelo guardado.");
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{model ? "Editar modelo" : "Agregar modelo"}</DialogTitle>
            <DialogDescription>Usa el identificador exacto que publica el proveedor en su documentación.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="m-id">Identificador en la API</Label>
              <Input id="m-id" className="font-mono" value={modelId} disabled={!!model} onChange={(e) => setModelId(e.target.value)} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="m-name">Nombre visible</Label>
              <Input id="m-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="m-ctx">Ventana de contexto (tokens)</Label>
              <Input id="m-ctx" inputMode="numeric" value={context} onChange={(e) => setContext(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="m-out">Máx. tokens de salida</Label>
              <Input id="m-out" inputMode="numeric" value={maxOut} onChange={(e) => setMaxOut(e.target.value)} />
            </div>
          </div>
          {kind === "OLLAMA" && (
            <p className="text-xs text-muted-foreground">
              En Ollama, la ventana de contexto se envía como <code>num_ctx</code>. Si la dejas vacía se calcula según el tamaño del
              prompt, para que no se recorte.
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={temperature} onCheckedChange={setTemperature} /> Acepta el parámetro temperature
          </label>
          <div className="space-y-2">
            <Label htmlFor="m-notes">Notas</Label>
            <Textarea id="m-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending || !modelId.trim()}>
              {pending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type TierForm = { min: string; input: string; output: string; cacheRead: string; cacheWrite: string };

export function PricingDialog({ model, trigger }: { model: ModelRow; trigger: ReactElement }) {
  const initialTiers: TierForm[] = model.prices.length
    ? model.prices.map((p) => ({
        min: String(p.minPromptTokens),
        input: String(p.inputPerMTok),
        output: String(p.outputPerMTok),
        cacheRead: p.cacheReadPerMTok?.toString() ?? "",
        cacheWrite: p.cacheWritePerMTok?.toString() ?? "",
      }))
    : [{ min: "0", input: "", output: "", cacheRead: "", cacheWrite: "" }];
  const [open, setOpen] = useState(false);
  const [tiers, setTiers] = useState(initialTiers);
  const [source, setSource] = useState(model.prices[0]?.sourceUrl ?? "");
  const [verifiedAt, setVerifiedAt] = useState((model.prices[0]?.verifiedAt ?? new Date().toISOString()).slice(0, 10));
  const [pending, startTransition] = useTransition();

  function update(index: number, patch: Partial<TierForm>) {
    setTiers((current) => current.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = tiers.map((t) => ({
      minPromptTokens: toInt(t.min) ?? 0,
      inputPerMTok: toNum(t.input) ?? NaN,
      outputPerMTok: toNum(t.output) ?? NaN,
      cacheReadPerMTok: toNum(t.cacheRead),
      cacheWritePerMTok: toNum(t.cacheWrite),
    }));
    if (parsed.some((t) => !Number.isFinite(t.inputPerMTok) || !Number.isFinite(t.outputPerMTok))) {
      return void toast.error("Completa los precios de entrada y salida de cada tramo.");
    }
    startTransition(async () => {
      const result = await savePricingAction({ modelRefId: model.id, tiers: parsed, sourceUrl: source, verifiedAt });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Precios guardados.");
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-3xl">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Precios de {model.displayName}</DialogTitle>
            <DialogDescription>
              USD por millón de tokens, copiados de la página oficial del proveedor. Un tramo aplica cuando los tokens de entrada
              (con caché) superan su umbral; el de 0 es el precio base.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <div className="hidden grid-cols-[1fr_1fr_1fr_1fr_1fr_auto] gap-2 text-xs text-muted-foreground sm:grid">
              <span>Más de (tokens)</span>
              <span>Entrada</span>
              <span>Salida</span>
              <span>Lectura de caché</span>
              <span>Escritura de caché</span>
              <span className="w-8" />
            </div>
            {tiers.map((t, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto]">
                <Input aria-label="Umbral" inputMode="numeric" value={t.min} disabled={i === 0 && t.min === "0"} onChange={(e) => update(i, { min: e.target.value })} />
                <Input aria-label="Entrada" inputMode="decimal" value={t.input} onChange={(e) => update(i, { input: e.target.value })} />
                <Input aria-label="Salida" inputMode="decimal" value={t.output} onChange={(e) => update(i, { output: e.target.value })} />
                <Input aria-label="Lectura de caché" inputMode="decimal" placeholder="—" value={t.cacheRead} onChange={(e) => update(i, { cacheRead: e.target.value })} />
                <Input aria-label="Escritura de caché" inputMode="decimal" placeholder="—" value={t.cacheWrite} onChange={(e) => update(i, { cacheWrite: e.target.value })} />
                <Button type="button" variant="ghost" size="icon" disabled={tiers.length === 1} aria-label="Quitar tramo" onClick={() => setTiers((c) => c.filter((_, j) => j !== i))}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setTiers((c) => [...c, { min: "", input: "", output: "", cacheRead: "", cacheWrite: "" }])}>
              <Plus /> Agregar tramo
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
            <div className="space-y-2">
              <Label htmlFor="p-source">Fuente oficial (URL)</Label>
              <Input id="p-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="https://…" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="p-date">Verificado el</Label>
              <Input id="p-date" type="date" value={verifiedAt} onChange={(e) => setVerifiedAt(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Guardando…" : "Guardar precios"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Remote = { modelId: string; displayName: string; contextWindow: number | null; inputPerMTok: number | null; outputPerMTok: number | null; imported: boolean };

export function ImportModelsDialog({ kind, providerName, trigger }: { kind: ProviderKindName; providerName: string; trigger: ReactElement }) {
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState<Remote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();

  function load(next: boolean) {
    setOpen(next);
    if (!next) return;
    setRemote(null);
    setError(null);
    setSelected(new Set());
    startTransition(async () => {
      const result = await listRemoteModelsAction(kind);
      if (result.ok) setRemote(result.data);
      else setError(result.error);
    });
  }

  function submit() {
    startTransition(async () => {
      const result = await importModelsAction({ kind, modelIds: [...selected] });
      if (!result.ok) return void toast.error(result.error);
      toast.success(`${result.data.count} modelo(s) importados.`);
      setOpen(false);
    });
  }

  const q = filter.trim().toLowerCase();
  const visible = (remote ?? []).filter((m) => !q || m.modelId.toLowerCase().includes(q) || m.displayName.toLowerCase().includes(q));

  return (
    <Dialog open={open} onOpenChange={load}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar modelos de {providerName}</DialogTitle>
          <DialogDescription>
            {kind === "OPENROUTER"
              ? "OpenRouter publica sus precios en su API: se importan con la fecha de hoy como verificación."
              : kind === "OLLAMA"
                ? "Modelos descargados en tu Ollama local; su costo es 0."
                : "Este proveedor no publica precios en su API: después de importar, registra los precios de la página oficial."}
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!remote && !error && <p className="text-sm text-muted-foreground">Consultando al proveedor…</p>}
        {remote && (
          <div className="space-y-2">
            <Input placeholder="Filtrar…" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <div className="max-h-[50vh] space-y-1 overflow-y-auto">
              {visible.length === 0 && <p className="text-sm text-muted-foreground">Sin modelos.</p>}
              {visible.slice(0, 300).map((m) => (
                <label key={m.modelId} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                  <Checkbox
                    checked={selected.has(m.modelId)}
                    disabled={m.imported}
                    onCheckedChange={(checked) =>
                      setSelected((s) => {
                        const next = new Set(s);
                        if (checked) next.add(m.modelId);
                        else next.delete(m.modelId);
                        return next;
                      })
                    }
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-mono text-xs">{m.modelId}</span>
                    {m.displayName !== m.modelId && <span className="ml-2 text-muted-foreground">{m.displayName}</span>}
                  </span>
                  {m.inputPerMTok !== null && (
                    <span className="font-mono text-xs text-muted-foreground">
                      ${m.inputPerMTok.toFixed(2)} / ${m.outputPerMTok?.toFixed(2)}
                    </span>
                  )}
                  {m.imported && <span className="text-xs text-muted-foreground">ya importado</span>}
                </label>
              ))}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button onClick={submit} disabled={pending || selected.size === 0}>
            Importar {selected.size > 0 ? selected.size : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
