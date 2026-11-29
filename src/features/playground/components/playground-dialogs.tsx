"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getRenderedPromptAction, saveAsTestCaseAction } from "../actions";
import type { PlaygroundMessage } from "../types";

type Rendered = {
  content: string;
  versionNumber: number | null;
  disabledSectionKeys: string[];
  missingVariables: string[];
  variables: Record<string, string>;
};

export function InspectPromptDialog({ renderedPromptId, onClose }: { renderedPromptId: string | null; onClose: () => void }) {
  const [data, setData] = useState<Rendered | null>(null);

  useEffect(() => {
    if (!renderedPromptId) return;
    let alive = true;
    getRenderedPromptAction(renderedPromptId).then((result) => {
      if (!alive) return;
      if (result.ok) setData(result.data);
      else toast.error(result.error);
    });
    return () => {
      alive = false;
      setData(null);
    };
  }, [renderedPromptId]);

  return (
    <Dialog open={renderedPromptId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>System prompt enviado</DialogTitle>
          <DialogDescription>Texto exacto que recibió el modelo en esta respuesta.</DialogDescription>
        </DialogHeader>
        {!data ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="outline">{data.versionNumber ? `Versión v${data.versionNumber}` : "Copia de trabajo"}</Badge>
              {data.disabledSectionKeys.length > 0 && <Badge variant="secondary">{data.disabledSectionKeys.length} secciones desactivadas</Badge>}
              {data.missingVariables.length > 0 && (
                <Badge variant="destructive">Sin definir: {data.missingVariables.map((v) => `{{${v}}}`).join(", ")}</Badge>
              )}
              {Object.keys(data.variables).length > 0 && (
                <Badge variant="outline">Variables: {Object.keys(data.variables).map((v) => `{{${v}}}`).join(", ")}</Badge>
              )}
            </div>
            <pre className="max-h-[60vh] overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap">{data.content}</pre>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RawOutputDialog({ message, onClose }: { message: PlaygroundMessage | null; onClose: () => void }) {
  return (
    <Dialog open={message !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Respuesta cruda del modelo</DialogTitle>
        </DialogHeader>
        {message && (
          <div className="space-y-3">
            <pre className="max-h-[40vh] overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap">{message.content || "(vacía)"}</pre>
            {message.parsed?.structured !== undefined && (
              <>
                <p className="text-sm font-medium">Datos estructurados</p>
                <pre className="max-h-[30vh] overflow-auto rounded-lg bg-muted p-3 font-mono text-xs">
                  {JSON.stringify(message.parsed.structured, null, 2)}
                </pre>
              </>
            )}
            {message.parsed?.checks && message.parsed.checks.length > 0 && (
              <>
                <p className="text-sm font-medium">Reglas del agente</p>
                <ul className="space-y-1 text-sm">
                  {message.parsed.checks.map((c) => (
                    <li key={c.id} className={c.passed ? "text-emerald-700" : "text-red-700"}>
                      {c.passed ? "✓" : "✗"} {c.label}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function SaveCaseDialog({ messageId, onClose }: { messageId: string | null; onClose: () => void }) {
  const [name, setName] = useState("");
  const [expected, setExpected] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!messageId) return;
    startTransition(async () => {
      const result = await saveAsTestCaseAction({ messageId, name, expectedBehavior: expected });
      if (!result.ok) return void toast.error(result.error);
      toast.success(`Caso de prueba guardado (${result.data.turns} turnos). Lo usarás en Evaluaciones.`);
      setName("");
      setExpected("");
      onClose();
    });
  }

  return (
    <Dialog open={messageId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Guardar como caso de prueba</DialogTitle>
            <DialogDescription>
              Se guarda la conversación hasta este mensaje del cliente. En las evaluaciones, cada versión del prompt responderá
              ese último mensaje.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="case-name">Nombre</Label>
            <Input id="case-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="space-y-2">
            <Label htmlFor="case-expected">Comportamiento esperado (para el evaluador IA)</Label>
            <Textarea id="case-expected" rows={3} value={expected} onChange={(e) => setExpected(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending ? "Guardando…" : "Guardar caso"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
