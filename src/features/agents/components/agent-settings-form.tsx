"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { AgentRule } from "@/lib/evals/deterministic";
import { TIME_ZONES } from "@/lib/labels";
import {
  DEFAULT_OUTPUT_FORMAT,
  type BubbleKind,
  type JsonOutputFormat,
  type OutputFormat,
  type TextOutputFormat,
} from "@/lib/output/parse";
import { deleteAgentAction, updateAgentSettingsAction } from "../actions";

type Props = {
  agent: {
    id: string;
    name: string;
    description: string;
    timeZone: string;
    outputFormat: OutputFormat;
    rules: AgentRule[];
  };
};

const DEFAULT_JSON: JsonOutputFormat = {
  mode: "json",
  itemsPath: "respuestas",
  typeField: "tipo",
  contentField: "contenido",
  typeMap: {},
  quickRepliesPath: "",
};

const SPLIT_OPTIONS = {
  "blank-lines": "Una burbuja por párrafo (línea en blanco)",
  lines: "Una burbuja por línea",
  delimiter: "Separador personalizado",
  none: "Todo en una burbuja",
};

const BUBBLE_KIND_LABELS: Record<BubbleKind, string> = {
  text: "Texto",
  audio: "Audio",
  image: "Imagen",
  video: "Video",
  file: "Archivo",
};

function typeMapToText(map: Record<string, BubbleKind>) {
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");
}

function textToTypeMap(text: string): Record<string, BubbleKind> {
  const valid = new Set(Object.keys(BUBBLE_KIND_LABELS));
  return Object.fromEntries(
    text
      .split(",")
      .map((pair) => pair.split("=").map((s) => s.trim()))
      .filter(([k, v]) => k && v && valid.has(v)),
  ) as Record<string, BubbleKind>;
}

export function AgentSettingsForm({ agent }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(agent.name);
  const [description, setDescription] = useState(agent.description);
  const [timeZone, setTimeZone] = useState(agent.timeZone);
  const [format, setFormat] = useState<OutputFormat>(agent.outputFormat);
  const [typeMapText, setTypeMapText] = useState(
    agent.outputFormat.mode === "json" ? typeMapToText(agent.outputFormat.typeMap) : "",
  );
  const [rules, setRules] = useState<AgentRule[]>(agent.rules);

  const zones = TIME_ZONES.includes(timeZone as (typeof TIME_ZONES)[number]) ? TIME_ZONES : [timeZone, ...TIME_ZONES];

  function updateRule(index: number, patch: Partial<AgentRule>) {
    setRules((current) => current.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function save() {
    const outputFormat: OutputFormat =
      format.mode === "json" ? { ...format, typeMap: textToTypeMap(typeMapText) } : format;
    startTransition(async () => {
      const result = await updateAgentSettingsAction({
        agentId: agent.id,
        name,
        description,
        timeZone,
        outputFormat,
        rules: rules.map((r) => ({ ...r, id: r.id.trim(), description: r.description.trim(), pattern: r.pattern.trim() })),
      });
      if (result.ok) toast.success("Configuración guardada.");
      else toast.error(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteAgentAction(agent.id);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Agente eliminado.");
      router.push("/clientes");
    });
  }

  const textFormat = format.mode === "text" ? (format as TextOutputFormat) : null;
  const jsonFormat = format.mode === "json" ? (format as JsonOutputFormat) : null;

  return (
    <div className="max-w-4xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Datos del agente</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="agent-name">Nombre</Label>
            <Input id="agent-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Zona horaria (para {"{{fecha_hoy}}"})</Label>
            <Select value={timeZone} onValueChange={(v) => v && setTimeZone(v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {zones.map((z) => (
                  <SelectItem key={z} value={z}>
                    {z}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="agent-description">Descripción</Label>
            <Textarea id="agent-description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Formato de salida</CardTitle>
          <CardDescription>
            Cómo se convierte la respuesta del modelo en burbujas y botones, igual que en el canal real.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Select
            value={format.mode}
            items={{ text: "Texto libre", json: "JSON estructurado" }}
            onValueChange={(mode) => setFormat(mode === "json" ? DEFAULT_JSON : DEFAULT_OUTPUT_FORMAT)}
          >
            <SelectTrigger className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="text">Texto libre</SelectItem>
              <SelectItem value="json">JSON estructurado</SelectItem>
            </SelectContent>
          </Select>

          {textFormat && (
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2 md:col-span-2">
                <Label>División en burbujas</Label>
                <Select
                  value={textFormat.split}
                  items={SPLIT_OPTIONS}
                  onValueChange={(split) => split && setFormat({ ...textFormat, split })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(SPLIT_OPTIONS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {textFormat.split === "delimiter" && (
                <div className="space-y-2">
                  <Label htmlFor="delimiter">Separador</Label>
                  <Input
                    id="delimiter"
                    value={textFormat.delimiter}
                    onChange={(e) => setFormat({ ...textFormat, delimiter: e.target.value })}
                  />
                </div>
              )}
              <div className="space-y-2 md:col-span-3">
                <Label htmlFor="qr-prefix">Prefijo de botones de respuesta rápida (opcional)</Label>
                <Input
                  id="qr-prefix"
                  placeholder="Ej.: Botones:   →   «Botones: Sí | No»"
                  value={textFormat.quickRepliesPrefix}
                  onChange={(e) => setFormat({ ...textFormat, quickRepliesPrefix: e.target.value })}
                />
              </div>
            </div>
          )}

          {jsonFormat && (
            <div className="grid gap-4 md:grid-cols-2">
              {(
                [
                  ["itemsPath", "Ruta de la lista de mensajes", "respuestas"],
                  ["typeField", "Campo del tipo", "tipo"],
                  ["contentField", "Campo del contenido", "contenido"],
                  ["quickRepliesPath", "Ruta de los botones (opcional)", "botones"],
                ] as const
              ).map(([field, label, placeholder]) => (
                <div key={field} className="space-y-2">
                  <Label htmlFor={field}>{label}</Label>
                  <Input
                    id={field}
                    placeholder={placeholder}
                    value={jsonFormat[field]}
                    onChange={(e) => setFormat({ ...jsonFormat, [field]: e.target.value })}
                  />
                </div>
              ))}
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="type-map">Tipos que no son texto (tipo=clase, separados por coma)</Label>
                <Input
                  id="type-map"
                  placeholder="audio=audio, imagen=image, video=video"
                  value={typeMapText}
                  onChange={(e) => setTypeMapText(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Clases válidas: {Object.keys(BUBBLE_KIND_LABELS).join(", ")}. Los tipos no listados se muestran como texto.
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reglas verificadas en cada respuesta</CardTitle>
          <CardDescription>
            Expresiones regulares (sin distinguir mayúsculas). «Prohibida»: falla si aparece. «Obligatoria»: falla si no
            aparece. Se aplican en las evaluaciones y se muestran en el playground.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {rules.length === 0 && <p className="text-sm text-muted-foreground">Sin reglas.</p>}
          {rules.map((rule, index) => (
            <div key={index} className="grid gap-2 rounded-lg p-3 ring-1 ring-foreground/10 md:grid-cols-[1fr_1fr_8rem_auto]">
              <Input
                aria-label="Descripción"
                placeholder="Descripción"
                value={rule.description}
                onChange={(e) => updateRule(index, { description: e.target.value })}
              />
              <Input
                aria-label="Patrón"
                placeholder="Patrón (regex)"
                className="font-mono text-xs"
                value={rule.pattern}
                onChange={(e) => updateRule(index, { pattern: e.target.value })}
              />
              <Select
                value={rule.kind}
                items={{ forbidden: "Prohibida", required: "Obligatoria" }}
                onValueChange={(kind) => kind && updateRule(index, { kind })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="forbidden">Prohibida</SelectItem>
                  <SelectItem value="required">Obligatoria</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Quitar regla"
                onClick={() => setRules((current) => current.filter((_, i) => i !== index))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setRules((current) => [
                ...current,
                { id: `regla-${Date.now().toString(36)}`, description: "", pattern: "", kind: "forbidden" },
              ])
            }
          >
            <Plus /> Agregar regla
          </Button>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="destructive">Eliminar agente</Button>} />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Eliminar el agente {agent.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                Se borran sus versiones, conocimiento, conversaciones y evaluaciones. El archivo .md de prompts/ no se toca.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={remove}>
                Eliminar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Button onClick={save} disabled={pending || !name.trim()}>
          {pending ? "Guardando…" : "Guardar configuración"}
        </Button>
      </div>
    </div>
  );
}
