"use client";

import { useState } from "react";
import { ChevronRight, KeyRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { PlaygroundModel, PlaygroundSettings, SectionOption } from "../types";

type Props = {
  settings: PlaygroundSettings;
  onChange: (patch: Partial<PlaygroundSettings>) => void;
  models: PlaygroundModel[];
  sources: Record<string, string>;
  sections: SectionOption[];
};

const EFFORT = { default: "Predeterminado", low: "Bajo", medium: "Medio", high: "Alto" };

export function PlaygroundSettingsPanel({ settings, onChange, models, sources, sections }: Props) {
  const [sectionsOpen, setSectionsOpen] = useState(settings.disabledSectionKeys.length > 0);
  const model = models.find((m) => m.id === settings.modelRefId);
  const modelItems = Object.fromEntries(models.map((m) => [m.id, m.label]));
  const disabled = new Set(settings.disabledSectionKeys);

  function toggleSection(key: string, off: boolean) {
    const next = new Set(disabled);
    if (off) next.add(key);
    else next.delete(key);
    onChange({ disabledSectionKeys: [...next] });
  }

  return (
    <div className="space-y-5 text-sm">
      <div className="space-y-2">
        <Label>Prompt</Label>
        <Select value={settings.source} items={sources} onValueChange={(v) => v && onChange({ source: v, disabledSectionKeys: [] })}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(sources).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label>Modelo</Label>
        <Select value={settings.modelRefId} items={modelItems} onValueChange={(v) => v && onChange({ modelRefId: v })}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Elige un modelo" />
          </SelectTrigger>
          <SelectContent>
            {models.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {model && !model.hasKey && (
          <p className="flex items-center gap-1 text-xs text-destructive">
            <KeyRound className="size-3.5" /> Falta la API key de este proveedor (Ajustes).
          </p>
        )}
        {models.length === 0 && <p className="text-xs text-muted-foreground">No hay modelos activos. Revísalos en Ajustes.</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="max-tokens">Máx. tokens de salida</Label>
        <Input
          id="max-tokens"
          inputMode="numeric"
          value={settings.maxTokens}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/\D/g, ""));
            if (n > 0) onChange({ maxTokens: Math.min(n, model?.maxOutputTokens ?? 128_000) });
          }}
        />
        <p className="text-xs text-muted-foreground">Incluye el razonamiento interno en modelos que piensan antes de responder.</p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Temperatura</Label>
          <span className="font-mono text-xs">{settings.temperature === null ? "predeterminada" : settings.temperature.toFixed(1)}</span>
        </div>
        {model?.supportsTemperature ? (
          <div className="flex items-center gap-3">
            <Slider
              min={0}
              max={1}
              step={0.1}
              value={[settings.temperature ?? 1]}
              onValueChange={(value) => onChange({ temperature: Array.isArray(value) ? value[0] : value })}
            />
            <button type="button" className="text-xs text-muted-foreground underline" onClick={() => onChange({ temperature: null })}>
              Restablecer
            </button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Este modelo no acepta temperatura (o no está verificado). Se usa la predeterminada.</p>
        )}
      </div>

      {(model?.providerKind === "ANTHROPIC" || model?.providerKind === "OPENAI") && (
        <div className="space-y-2">
          <Label>{model.providerKind === "OPENAI" ? "Esfuerzo de razonamiento" : "Esfuerzo (effort)"}</Label>
          <Select
            value={settings.effort ?? "default"}
            items={EFFORT}
            onValueChange={(v) => onChange({ effort: v === "default" || !v ? null : (v as "low" | "medium" | "high") })}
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
          <p className="text-xs text-muted-foreground">
            Bajo = respuestas más rápidas y baratas; alto = más razonamiento.
            {model.providerKind === "OPENAI" && " Solo para modelos de razonamiento; en otros, déjalo en Predeterminado."}
          </p>
        </div>
      )}

      <label className="flex items-center justify-between gap-2">
        <span>Simular tiempo de escritura</span>
        <Switch checked={settings.typing} onCheckedChange={(typing) => onChange({ typing })} />
      </label>

      <Collapsible open={sectionsOpen} onOpenChange={setSectionsOpen} className="space-y-2">
        <CollapsibleTrigger className="flex w-full items-center gap-1 text-left font-medium">
          <ChevronRight className={cn("size-4 transition-transform", sectionsOpen && "rotate-90")} />
          Probar sin secciones
          {disabled.size > 0 && <Badge variant="secondary">{disabled.size} desactivadas</Badge>}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <p className="mb-2 text-xs text-muted-foreground">
            Las secciones marcadas no se envían al modelo (con sus subsecciones). El archivo no cambia.
          </p>
          <div className="max-h-72 space-y-0.5 overflow-y-auto rounded-lg p-1 ring-1 ring-foreground/10">
            {sections.length === 0 && <p className="p-2 text-xs text-muted-foreground">El prompt no tiene secciones.</p>}
            {sections.map((s) => (
              <label key={s.key} className="flex items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-muted" style={{ paddingLeft: (s.level - 1) * 10 + 4 }}>
                <Checkbox checked={disabled.has(s.key)} onCheckedChange={(checked) => toggleSection(s.key, checked === true)} />
                <span className={cn("truncate", disabled.has(s.key) && "text-muted-foreground line-through")}>{s.title || "(sin título)"}</span>
              </label>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
