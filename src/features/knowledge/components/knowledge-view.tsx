"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/format";
import { KNOWLEDGE_KINDS, KNOWLEDGE_LABELS, type KnowledgeKind } from "@/lib/knowledge/schema";
import type { BuiltinVariable } from "@/lib/knowledge/variables";
import { ConfirmDialog } from "@/features/prompt/components/workspace-dialogs";
import {
  deleteKnowledgeItemAction,
  deleteVariableAction,
  moveKnowledgeItemAction,
  saveVariableAction,
  setKnowledgeItemActiveAction,
} from "../actions";
import { KNOWLEDGE_FIELDS, KnowledgeItemDialog } from "./knowledge-item-dialog";

type Item = { id: string; kind: KnowledgeKind; active: boolean; data: Record<string, unknown> };
type CustomVariable = { id: string; name: string; value: string; description: string };

type Props = {
  agentId: string;
  items: Item[];
  invalid: { id: string; kind: KnowledgeKind; error: string }[];
  builtins: (BuiltinVariable & { value: string })[];
  custom: CustomVariable[];
};

function summary(item: Item): { title: string; detail: string } {
  const d = item.data;
  if (item.kind === "SERVICE") {
    const price = typeof d.price === "number" ? formatMoney(d.price, String(d.currency ?? "COP")) : "Sin precio";
    return { title: String(d.name ?? ""), detail: [price, d.description].filter(Boolean).join(" · ") };
  }
  const [first, second] = KNOWLEDGE_FIELDS[item.kind];
  return { title: String(d[first.name] ?? ""), detail: String(d[second?.name] ?? "") };
}

function VariableDialog({ agentId, variable, trigger }: { agentId: string; variable?: CustomVariable; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(variable?.name ?? "");
  const [value, setValue] = useState(variable?.value ?? "");
  const [description, setDescription] = useState(variable?.description ?? "");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveVariableAction({ agentId, variableId: variable?.id, name, value, description });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Variable guardada.");
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{variable ? "Editar variable" : "Nueva variable"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="var-name">Nombre (se usa como {"{{nombre}}"})</Label>
            <Input id="var-name" className="font-mono" value={name} onChange={(e) => setName(e.target.value)} placeholder="nombre_negocio" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="var-value">Valor</Label>
            <Textarea id="var-value" rows={5} value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="var-description">Descripción</Label>
            <Input id="var-description" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function KnowledgeView({ agentId, items, invalid, builtins, custom }: Props) {
  const [pending, startTransition] = useTransition();
  const [toDelete, setToDelete] = useState<{ type: "item" | "variable"; id: string } | null>(null);

  function run(promise: Promise<{ ok: boolean; error?: string }>) {
    startTransition(async () => {
      const result = await promise;
      if (!result.ok) toast.error(result.error ?? "Error");
    });
  }

  function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    setToDelete(null);
    run(target.type === "item" ? deleteKnowledgeItemAction(target.id) : deleteVariableAction(target.id));
  }

  return (
    <Tabs defaultValue="SERVICE" className="space-y-4">
      <TabsList className="flex h-auto flex-wrap">
        {KNOWLEDGE_KINDS.map((kind) => (
          <TabsTrigger key={kind} value={kind}>
            {KNOWLEDGE_LABELS[kind].plural}
            <Badge variant="outline" className="ml-1">
              {items.filter((i) => i.kind === kind).length}
            </Badge>
          </TabsTrigger>
        ))}
        <TabsTrigger value="variables">Variables</TabsTrigger>
      </TabsList>

      {invalid.length > 0 && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertDescription>
            {invalid.length} registro(s) tienen datos no válidos y no se usan en el prompt: {invalid.map((i) => i.error).join("; ")}
          </AlertDescription>
        </Alert>
      )}

      {KNOWLEDGE_KINDS.map((kind) => {
        const list = items.filter((i) => i.kind === kind);
        return (
          <TabsContent key={kind} value={kind}>
            <Card>
              <CardHeader>
                <CardTitle>{KNOWLEDGE_LABELS[kind].plural}</CardTitle>
                <CardDescription>
                  Solo se usan los registros activos. Variables que se llenan con esta lista:{" "}
                  {builtins
                    .filter((b) => b.source === kind)
                    .map((b) => (
                      <code key={b.name} className="mr-1 rounded bg-muted px-1 text-xs">{`{{${b.name}}}`}</code>
                    ))}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {list.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Sin registros. La variable quedará vacía y el editor lo avisará; el laboratorio no inventa datos.
                  </p>
                )}
                {list.map((item, index) => {
                  const { title, detail } = summary(item);
                  return (
                    <div key={item.id} className="flex items-start gap-3 rounded-lg p-3 ring-1 ring-foreground/10">
                      <Switch
                        checked={item.active}
                        disabled={pending}
                        onCheckedChange={(active) => run(setKnowledgeItemActiveAction({ itemId: item.id, active }))}
                        aria-label="Activo"
                      />
                      <div className="min-w-0 flex-1">
                        <p className={item.active ? "font-medium" : "font-medium text-muted-foreground line-through"}>{title}</p>
                        {detail && <p className="line-clamp-2 text-sm text-muted-foreground">{detail}</p>}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" size="icon-sm" disabled={pending || index === 0} aria-label="Subir" onClick={() => run(moveKnowledgeItemAction({ itemId: item.id, direction: "up" }))}>
                          <ArrowUp />
                        </Button>
                        <Button variant="ghost" size="icon-sm" disabled={pending || index === list.length - 1} aria-label="Bajar" onClick={() => run(moveKnowledgeItemAction({ itemId: item.id, direction: "down" }))}>
                          <ArrowDown />
                        </Button>
                        <KnowledgeItemDialog
                          agentId={agentId}
                          kind={kind}
                          item={item}
                          trigger={
                            <Button variant="ghost" size="icon-sm" aria-label="Editar">
                              <Pencil />
                            </Button>
                          }
                        />
                        <Button variant="ghost" size="icon-sm" aria-label="Eliminar" onClick={() => setToDelete({ type: "item", id: item.id })}>
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  );
                })}
                <KnowledgeItemDialog
                  agentId={agentId}
                  kind={kind}
                  trigger={
                    <Button variant="outline" size="sm">
                      <Plus /> Agregar {KNOWLEDGE_LABELS[kind].singular.toLowerCase()}
                    </Button>
                  }
                />
              </CardContent>
            </Card>
          </TabsContent>
        );
      })}

      <TabsContent value="variables" className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Variables integradas</CardTitle>
            <CardDescription>Se calculan solas con la base de conocimiento. Este es el texto que se inyecta hoy.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {builtins.map((b) => (
              <div key={b.name} className="rounded-lg p-3 ring-1 ring-foreground/10">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded bg-muted px-1.5 text-sm">{`{{${b.name}}}`}</code>
                  <span className="text-sm text-muted-foreground">{b.description}</span>
                  {!b.value && <Badge variant="outline">Vacía</Badge>}
                </div>
                {b.value && <pre className="mt-2 max-h-40 overflow-auto rounded bg-muted/50 p-2 text-xs whitespace-pre-wrap">{b.value}</pre>}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Variables propias</CardTitle>
            <CardDescription>Texto fijo que quieras reutilizar en el prompt, por ejemplo el nombre del negocio.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {custom.length === 0 && <p className="text-sm text-muted-foreground">Sin variables propias.</p>}
            {custom.map((v) => (
              <div key={v.id} className="flex items-start gap-3 rounded-lg p-3 ring-1 ring-foreground/10">
                <div className="min-w-0 flex-1">
                  <code className="rounded bg-muted px-1.5 text-sm">{`{{${v.name}}}`}</code>
                  {v.description && <span className="ml-2 text-sm text-muted-foreground">{v.description}</span>}
                  <p className="mt-1 line-clamp-2 text-sm">{v.value || <span className="text-muted-foreground">(vacía)</span>}</p>
                </div>
                <VariableDialog
                  agentId={agentId}
                  variable={v}
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label="Editar">
                      <Pencil />
                    </Button>
                  }
                />
                <Button variant="ghost" size="icon-sm" aria-label="Eliminar" onClick={() => setToDelete({ type: "variable", id: v.id })}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            <VariableDialog
              agentId={agentId}
              trigger={
                <Button variant="outline" size="sm">
                  <Plus /> Nueva variable
                </Button>
              }
            />
          </CardContent>
        </Card>
      </TabsContent>

      <ConfirmDialog
        open={toDelete !== null}
        title="¿Eliminar?"
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        onCancel={() => setToDelete(null)}
        onConfirm={confirmDelete}
      />
    </Tabs>
  );
}
