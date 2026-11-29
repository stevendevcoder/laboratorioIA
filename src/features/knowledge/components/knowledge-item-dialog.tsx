"use client";

import { useState, useTransition, type ReactElement } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KNOWLEDGE_LABELS, type KnowledgeKind } from "@/lib/knowledge/schema";
import { saveKnowledgeItemAction } from "../actions";

type Field = { name: string; label: string; type: "text" | "textarea" | "price" | "currency"; placeholder?: string };

export const KNOWLEDGE_FIELDS: Record<KnowledgeKind, Field[]> = {
  SERVICE: [
    { name: "name", label: "Nombre del servicio", type: "text" },
    { name: "description", label: "Descripción", type: "textarea" },
    { name: "price", label: "Precio (vacío si no aplica)", type: "price", placeholder: "50000" },
    { name: "currency", label: "Moneda", type: "currency", placeholder: "COP" },
    { name: "notes", label: "Notas para el agente", type: "textarea" },
  ],
  PAYMENT_METHOD: [
    { name: "name", label: "Método", type: "text", placeholder: "Nequi, Bancolombia…" },
    { name: "details", label: "Datos (cuenta, titular…)", type: "textarea" },
    { name: "instructions", label: "Instrucciones", type: "textarea" },
  ],
  SCHEDULE: [
    { name: "label", label: "Días", type: "text", placeholder: "Lunes a viernes" },
    { name: "hours", label: "Horario", type: "text", placeholder: "9:00 a. m. a 6:00 p. m." },
    { name: "notes", label: "Notas", type: "textarea" },
  ],
  FAQ: [
    { name: "question", label: "Pregunta", type: "text" },
    { name: "answer", label: "Respuesta aprobada", type: "textarea" },
  ],
  OBJECTION: [
    { name: "objection", label: "Objeción del cliente", type: "text" },
    { name: "response", label: "Respuesta aprobada", type: "textarea" },
  ],
  INFO: [
    { name: "title", label: "Título", type: "text" },
    { name: "content", label: "Contenido", type: "textarea" },
  ],
};

type Values = Record<string, string>;

function toValues(kind: KnowledgeKind, data: Record<string, unknown> | null): Values {
  return Object.fromEntries(
    KNOWLEDGE_FIELDS[kind].map((f) => {
      const raw = data?.[f.name];
      if (f.type === "currency") return [f.name, String(raw ?? "COP")];
      return [f.name, raw === null || raw === undefined ? "" : String(raw)];
    }),
  );
}

function toData(kind: KnowledgeKind, values: Values): Record<string, unknown> {
  return Object.fromEntries(
    KNOWLEDGE_FIELDS[kind].map((f) => {
      const v = values[f.name] ?? "";
      if (f.type === "price") {
        const normalized = v.replace(/[^\d.,]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
        return [f.name, normalized === "" ? null : Number(normalized)];
      }
      return [f.name, v];
    }),
  );
}

export function KnowledgeItemDialog({
  agentId,
  kind,
  item,
  trigger,
}: {
  agentId: string;
  kind: KnowledgeKind;
  item?: { id: string; data: Record<string, unknown> };
  trigger: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Values>(() => toValues(kind, item?.data ?? null));
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveKnowledgeItemAction({ agentId, itemId: item?.id, kind, data: toData(kind, values) });
      if (!result.ok) return void toast.error(result.error);
      toast.success(item ? "Cambios guardados." : `${KNOWLEDGE_LABELS[kind].singular} agregado.`);
      setOpen(false);
      if (!item) setValues(toValues(kind, null));
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setValues(toValues(kind, item?.data ?? null));
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {item ? "Editar" : "Agregar"} {KNOWLEDGE_LABELS[kind].singular.toLowerCase()}
            </DialogTitle>
          </DialogHeader>
          {KNOWLEDGE_FIELDS[kind].map((field) => (
            <div key={field.name} className="space-y-2">
              <Label htmlFor={`k-${field.name}`}>{field.label}</Label>
              {field.type === "textarea" ? (
                <Textarea
                  id={`k-${field.name}`}
                  rows={field.name === "content" ? 8 : 3}
                  value={values[field.name]}
                  onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
                />
              ) : (
                <Input
                  id={`k-${field.name}`}
                  inputMode={field.type === "price" ? "decimal" : undefined}
                  placeholder={field.placeholder}
                  value={values[field.name]}
                  onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
                  className={field.type === "currency" ? "w-28 uppercase" : undefined}
                />
              )}
            </div>
          ))}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
