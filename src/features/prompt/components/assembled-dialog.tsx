"use client";

import { useState, useTransition, type ReactElement } from "react";
import { Copy, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCop, formatNumber, formatUsd } from "@/lib/format";
import { previewAssembledAction } from "../actions";

export type CostModel = {
  id: string;
  label: string;
  inputPerMTok: number | null;
  cacheReadPerMTok: number | null;
};

type Preview = { content: string; missing: string[]; empty: string[]; tokens: number };

export function AssembledDialog({
  agentId,
  getContent,
  models,
  copPerUsd,
  children,
}: {
  agentId: string;
  getContent: () => string;
  models: CostModel[];
  copPerUsd: number | null;
  children: ReactElement;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, startTransition] = useTransition();

  function load(open: boolean) {
    if (!open) return;
    setPreview(null);
    startTransition(async () => {
      const result = await previewAssembledAction({ agentId, content: getContent() });
      if (!result.ok) return void toast.error(result.error);
      setPreview(result.data);
    });
  }

  const priced = models.filter((m) => m.inputPerMTok !== null);

  return (
    <Dialog onOpenChange={load}>
      <DialogTrigger render={children} />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Vista ensamblada</DialogTitle>
          <DialogDescription>
            El system prompt exacto que recibe el modelo: variables reemplazadas con la base de conocimiento actual.
          </DialogDescription>
        </DialogHeader>
        {pending || !preview ? (
          <p className="text-sm text-muted-foreground">Ensamblando…</p>
        ) : (
          <div className="space-y-4">
            {(preview.missing.length > 0 || preview.empty.length > 0) && (
              <Alert>
                <TriangleAlert />
                <AlertDescription>
                  {preview.missing.length > 0 && (
                    <p>
                      Sin definir (quedan tal cual): <span className="font-mono">{preview.missing.map((v) => `{{${v}}}`).join(", ")}</span>
                    </p>
                  )}
                  {preview.empty.length > 0 && (
                    <p>
                      Vacías por falta de datos en la base de conocimiento:{" "}
                      <span className="font-mono">{preview.empty.map((v) => `{{${v}}}`).join(", ")}</span>
                    </p>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <p className="text-sm font-medium">
                Costo estimado del system prompt por llamada (≈{formatNumber(preview.tokens)} tokens)
              </p>
              {priced.length === 0 ? (
                <p className="text-sm text-muted-foreground">No hay modelos con precio registrado. Configúralos en Ajustes.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Modelo</TableHead>
                      <TableHead className="text-right">Primera llamada</TableHead>
                      <TableHead className="text-right">Con caché</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {priced.map((m) => {
                      const full = (preview.tokens * (m.inputPerMTok ?? 0)) / 1e6;
                      const cached = m.cacheReadPerMTok !== null ? (preview.tokens * m.cacheReadPerMTok) / 1e6 : null;
                      return (
                        <TableRow key={m.id}>
                          <TableCell>{m.label}</TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatUsd(full)}
                            {copPerUsd ? ` · ${formatCop(full * copPerUsd)}` : ""}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {cached === null ? "—" : `${formatUsd(cached)}${copPerUsd ? ` · ${formatCop(cached * copPerUsd)}` : ""}`}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
              <p className="text-xs text-muted-foreground">
                Tokens aproximados con el tokenizador de OpenAI; cada proveedor cuenta distinto. Solo incluye la entrada del
                system prompt, no los mensajes ni la respuesta.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Prompt final</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigator.clipboard.writeText(preview.content).then(() => toast.success("Copiado."))}
                >
                  <Copy /> Copiar
                </Button>
              </div>
              <pre className="max-h-[50vh] overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                {preview.content}
              </pre>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
