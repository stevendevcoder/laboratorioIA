"use client";

import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { flattenFields } from "@/lib/output/fields";
import type { ParsedOutput } from "@/lib/output/parse";
import { cn } from "@/lib/utils";

/** "?" button that shows which JSON fields produced a reply and what else the model returned. */
export function StructuredPopover({ parsed, itemsPath = "respuestas" }: { parsed: ParsedOutput | null | undefined; itemsPath?: string }) {
  const [showRaw, setShowRaw] = useState(false);
  if (!parsed || parsed.structured === undefined) return null;
  const structured = parsed.structured as Record<string, unknown>;
  const listKey = Object.prototype.hasOwnProperty.call(structured ?? {}, itemsPath)
    ? itemsPath
    : (["respuestas", "mensajes", "responses", "messages"].find((k) => Array.isArray(structured?.[k])) ?? itemsPath);
  const items = Array.isArray(structured?.[listKey]) ? (structured[listKey] as unknown[]) : [];
  const fields = flattenFields(structured, [listKey]);
  const filled = fields.filter((f) => !f.empty);
  const empty = fields.filter((f) => f.empty);

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon-xs" aria-label="Ver los campos del JSON" title="Ver los campos del JSON" />}>
        <CircleHelp />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[70vh] w-[26rem] max-w-[90vw] overflow-y-auto text-xs">
        <div className="space-y-1">
          <p className="font-medium text-sm">Burbujas · <span className="font-mono">{listKey}</span></p>
          {items.length === 0 && <p className="text-muted-foreground">Lista vacía: el agente no envió mensajes.</p>}
          <ol className="space-y-1">
            {items.map((item, i) => (
              <li key={i} className="rounded-md bg-muted px-2 py-1">
                <span className="text-muted-foreground">#{i + 1}</span>{" "}
                {item && typeof item === "object" ? (
                  Object.entries(item as Record<string, unknown>).map(([k, v]) => (
                    <span key={k} className="mr-2">
                      <span className="font-mono text-muted-foreground">{k}:</span> <span className="break-words">{String(v)}</span>
                    </span>
                  ))
                ) : (
                  <span>{String(item)}</span>
                )}
              </li>
            ))}
          </ol>
        </div>

        {filled.length > 0 && (
          <div className="space-y-1">
            <p className="font-medium text-sm">Otros campos</p>
            <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-0.5">
              {filled.map((f) => (
                <div key={f.path} className="contents">
                  <dt className="truncate font-mono text-muted-foreground" title={f.path}>{f.path}</dt>
                  <dd className="break-words">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {empty.length > 0 && (
          <p className="text-muted-foreground">
            Sin valor: <span className="font-mono">{empty.map((f) => f.path).join(", ")}</span>
          </p>
        )}

        {parsed.detectedJson && (
          <p className="text-muted-foreground">
            Detectado automáticamente. Puedes fijar el formato JSON del agente en Configuración.
          </p>
        )}

        <Button variant="outline" size="xs" onClick={() => setShowRaw((v) => !v)}>
          {showRaw ? "Ocultar JSON" : "Ver JSON completo"}
        </Button>
        {showRaw && (
          <pre className={cn("max-h-64 overflow-auto rounded-md bg-muted p-2 font-mono text-[11px] whitespace-pre-wrap")}>
            {JSON.stringify(structured, null, 2)}
          </pre>
        )}
      </PopoverContent>
    </Popover>
  );
}
