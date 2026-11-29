"use client";

import { useState, useTransition } from "react";
import { Download, KeyRound, Pencil, PlugZap, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/features/prompt/components/workspace-dialogs";
import { formatNumber, formatUsd } from "@/lib/format";
import type { ProviderKindName } from "@/lib/labels";
import {
  clearApiKeyAction,
  deleteModelAction,
  saveProviderAction,
  setApiKeyAction,
  testProviderAction,
  updateModelAction,
} from "../actions";
import { ImportModelsDialog, ModelDialog, PricingDialog, type ModelRow } from "./model-dialogs";

export type ProviderView = {
  kind: ProviderKindName;
  name: string;
  baseUrl: string;
  enabled: boolean;
  hasKey: boolean;
  apiKeyHint: string | null;
  needsApiKey: boolean;
  monthlyBudgetUsd: number | null;
  budgetMode: "WARN" | "BLOCK";
  spentThisMonthUsd: number;
  models: ModelRow[];
};

const KEY_HELP: Partial<Record<ProviderKindName, string>> = {
  ANTHROPIC: "Créala en platform.claude.com → API keys.",
  OPENAI: "Créala en platform.openai.com → API keys.",
  OPENROUTER: "Créala en openrouter.ai → Keys.",
};

function priceSummary(model: ModelRow) {
  const base = model.prices.find((p) => p.minPromptTokens === 0);
  if (!base) return <span className="text-destructive">Sin precio</span>;
  return (
    <span className="font-mono text-xs">
      ${base.inputPerMTok} / ${base.outputPerMTok}
      {base.cacheReadPerMTok !== null && <span className="text-muted-foreground"> · caché ${base.cacheReadPerMTok}</span>}
      {model.prices.length > 1 && <span className="text-muted-foreground"> · {model.prices.length} tramos</span>}
    </span>
  );
}

export function ProviderCard({ provider }: { provider: ProviderView }) {
  const [pending, startTransition] = useTransition();
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl);
  const [enabled, setEnabled] = useState(provider.enabled);
  const [budget, setBudget] = useState(provider.monthlyBudgetUsd?.toString() ?? "");
  const [budgetMode, setBudgetMode] = useState(provider.budgetMode);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  function run<T>(promise: Promise<{ ok: true; data: T } | { ok: false; error: string }>, success: (data: T) => string) {
    startTransition(async () => {
      const result = await promise;
      if (result.ok) toast.success(success(result.data));
      else toast.error(result.error);
    });
  }

  function saveProvider() {
    const amount = budget.trim() === "" ? null : Number(budget.replace(",", "."));
    if (amount !== null && !Number.isFinite(amount)) return void toast.error("El presupuesto no es un número.");
    run(saveProviderAction({ kind: provider.kind, baseUrl, enabled, monthlyBudgetUsd: amount, budgetMode }), () => "Proveedor guardado.");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {provider.name}
          {provider.needsApiKey &&
            (provider.hasKey ? (
              <Badge variant="secondary">
                <KeyRound /> Key {provider.apiKeyHint}
              </Badge>
            ) : (
              <Badge variant="destructive">Sin API key</Badge>
            ))}
          {!provider.enabled && <Badge variant="outline">Desactivado</Badge>}
        </CardTitle>
        <CardDescription>
          Gastado este mes: {formatUsd(provider.spentThisMonthUsd)}
          {provider.monthlyBudgetUsd !== null && ` de ${formatUsd(provider.monthlyBudgetUsd)}`}
        </CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => run(testProviderAction(provider.kind), (d) => d.message)}>
            <PlugZap /> Probar conexión
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-5">
        {provider.needsApiKey && (
          <div className="space-y-2">
            <Label htmlFor={`key-${provider.kind}`}>API key</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id={`key-${provider.kind}`}
                type="password"
                autoComplete="off"
                className="max-w-md font-mono"
                placeholder={provider.hasKey ? "Escribe una nueva para reemplazarla" : "Pega aquí tu API key"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              <Button
                disabled={pending || !apiKey.trim()}
                onClick={() =>
                  run(setApiKeyAction({ kind: provider.kind, apiKey }), () => {
                    setApiKey("");
                    return "API key guardada (cifrada).";
                  })
                }
              >
                Guardar key
              </Button>
              {provider.hasKey && (
                <Button variant="ghost" disabled={pending} onClick={() => run(clearApiKeyAction(provider.kind), () => "API key eliminada.")}>
                  Quitar
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {KEY_HELP[provider.kind]} Se guarda cifrada en tu base de datos y nunca se muestra completa.
            </p>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-[1fr_10rem_12rem_auto_auto] md:items-end">
          <div className="space-y-2">
            <Label htmlFor={`url-${provider.kind}`}>URL base {provider.kind === "OLLAMA" ? "" : "(opcional)"}</Label>
            <Input id={`url-${provider.kind}`} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="Predeterminada del proveedor" />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`budget-${provider.kind}`}>Presupuesto mensual (USD)</Label>
            <Input id={`budget-${provider.kind}`} inputMode="decimal" placeholder="Sin límite" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Al llegar al límite</Label>
            <Select
              value={budgetMode}
              items={{ WARN: "Solo avisar", BLOCK: "Bloquear llamadas" }}
              onValueChange={(v) => v && setBudgetMode(v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="WARN">Solo avisar</SelectItem>
                <SelectItem value="BLOCK">Bloquear llamadas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <Switch checked={enabled} onCheckedChange={setEnabled} /> Activo
          </label>
          <Button variant="outline" disabled={pending} onClick={saveProvider}>
            Guardar
          </Button>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">Modelos</p>
            <div className="flex gap-2">
              <ImportModelsDialog
                kind={provider.kind}
                providerName={provider.name}
                trigger={
                  <Button variant="outline" size="sm">
                    <Download /> Importar
                  </Button>
                }
              />
              <ModelDialog
                kind={provider.kind}
                trigger={
                  <Button variant="outline" size="sm">
                    <Plus /> Agregar
                  </Button>
                }
              />
            </div>
          </div>
          {provider.models.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin modelos registrados.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Modelo</TableHead>
                  <TableHead>Contexto</TableHead>
                  <TableHead>USD / millón (entrada / salida)</TableHead>
                  <TableHead>Verificado</TableHead>
                  <TableHead>Activo</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {provider.models.map((model) => {
                  const base = model.prices[0];
                  return (
                    <TableRow key={model.id}>
                      <TableCell>
                        <p className="font-medium">{model.displayName}</p>
                        <p className="font-mono text-xs text-muted-foreground">{model.modelId}</p>
                        {model.notes && <p className="max-w-xs text-xs whitespace-normal text-muted-foreground">{model.notes}</p>}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{model.contextWindow ? formatNumber(model.contextWindow) : "—"}</TableCell>
                      <TableCell>{priceSummary(model)}</TableCell>
                      <TableCell className="text-xs">
                        {base ? (
                          base.sourceUrl === "local" ? (
                            "Local"
                          ) : (
                            <a href={base.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                              {base.verifiedAt.slice(0, 10)}
                            </a>
                          )
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={model.active}
                          disabled={pending}
                          onCheckedChange={(active) => run(updateModelAction({ modelRefId: model.id, ...model, active }), () => (active ? "Modelo activado." : "Modelo desactivado."))}
                        />
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <PricingDialog
                          model={model}
                          trigger={
                            <Button variant="ghost" size="sm">
                              Precios
                            </Button>
                          }
                        />
                        <ModelDialog
                          kind={provider.kind}
                          model={model}
                          trigger={
                            <Button variant="ghost" size="icon-sm" aria-label="Editar modelo">
                              <Pencil />
                            </Button>
                          }
                        />
                        <Button variant="ghost" size="icon-sm" aria-label="Eliminar modelo" onClick={() => setDeleteId(model.id)}>
                          <Trash2 />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </CardContent>
      <ConfirmDialog
        open={deleteId !== null}
        title="¿Eliminar el modelo?"
        description="Se borran también sus precios y presets. El historial de llamadas se conserva."
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          const id = deleteId;
          setDeleteId(null);
          if (id) run(deleteModelAction(id), () => "Modelo eliminado.");
        }}
      />
    </Card>
  );
}
