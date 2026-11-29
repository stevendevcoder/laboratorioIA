"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import type { LintIssue } from "@/lib/prompts/lint";
import { findExternalExpressions, findVariables } from "@/lib/prompts/variables";
import { saveSectionMetaAction } from "../actions";
import { SECTION_COLORS } from "./section-tree";
import { WordDiff } from "./word-diff";

export type SectionMetaValue = { tags: string[]; color: string | null; notes: string };

type Props = {
  agentId: string;
  sectionKey: string | null;
  title: string;
  line: number;
  level: number | null;
  ownTokens: number;
  subtreeTokens: number;
  totalTokens: number;
  text: string;
  knownVariables: Set<string>;
  issues: LintIssue[];
  meta: SectionMetaValue;
  onMetaSaved: (key: string, meta: SectionMetaValue) => void;
  change: { status: "added" | "modified" | "unchanged" | null; before: string; baseNumber: number | null };
};

function MetaEditor({ agentId, sectionKey, meta, onMetaSaved }: { agentId: string; sectionKey: string; meta: SectionMetaValue; onMetaSaved: Props["onMetaSaved"] }) {
  const [color, setColor] = useState(meta.color);
  const [tags, setTags] = useState(meta.tags.join(", "));
  const [notes, setNotes] = useState(meta.notes);
  const [pending, startTransition] = useTransition();

  function save(next: { color?: string | null } = {}) {
    const value: SectionMetaValue = {
      color: next.color !== undefined ? next.color : color,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      notes,
    };
    startTransition(async () => {
      const result = await saveSectionMetaAction({ agentId, key: sectionKey, ...value });
      if (!result.ok) return void toast.error(result.error);
      onMetaSaved(sectionKey, value);
      if (next.color === undefined) toast.success("Notas guardadas.");
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label>Color</Label>
        <div className="flex gap-1.5">
          <button
            type="button"
            className={cn("size-5 rounded-full border text-[10px] text-muted-foreground", !color && "ring-2 ring-primary ring-offset-1")}
            onClick={() => {
              setColor(null);
              save({ color: null });
            }}
            aria-label="Sin color"
          >
            ×
          </button>
          {Object.entries(SECTION_COLORS).map(([name, hex]) => (
            <button
              key={name}
              type="button"
              className={cn("size-5 rounded-full", color === name && "ring-2 ring-primary ring-offset-1")}
              style={{ backgroundColor: hex }}
              onClick={() => {
                setColor(name);
                save({ color: name });
              }}
              aria-label={`Color ${name}`}
            />
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="section-tags">Etiquetas</Label>
        <Input id="section-tags" placeholder="venta, seguridad" value={tags} onChange={(e) => setTags(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="section-notes">Notas (no se envían al modelo)</Label>
        <Textarea id="section-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => save()}>
        {pending ? "Guardando…" : "Guardar etiquetas y notas"}
      </Button>
    </div>
  );
}

export function SectionDetails(props: Props) {
  const variables = [...new Set(findVariables(props.text).map((v) => v.name))];
  const externals = findExternalExpressions(props.text).length;
  const share = props.totalTokens > 0 ? (props.subtreeTokens / props.totalTokens) * 100 : 0;

  return (
    <div className="space-y-5 text-sm">
      <div className="space-y-1">
        <p className="font-medium break-words">{props.title}</p>
        <p className="text-xs text-muted-foreground">
          Línea {props.line}
          {props.level ? ` · Nivel ${"#".repeat(props.level)}` : ""}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-muted/60 p-2">
          <p className="text-xs text-muted-foreground">Tokens propios</p>
          <p className="font-mono">≈{formatNumber(props.ownTokens)}</p>
        </div>
        <div className="rounded-lg bg-muted/60 p-2">
          <p className="text-xs text-muted-foreground">Con subsecciones</p>
          <p className="font-mono">
            ≈{formatNumber(props.subtreeTokens)} <span className="text-xs text-muted-foreground">({share.toFixed(1)} %)</span>
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground uppercase">Variables</p>
        {variables.length === 0 && externals === 0 ? (
          <p className="text-xs text-muted-foreground">Sin variables.</p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {variables.map((name) => (
              <Badge key={name} variant={props.knownVariables.has(name) ? "secondary" : "destructive"} className="font-mono">
                {`{{${name}}}`}
              </Badge>
            ))}
            {externals > 0 && <Badge variant="outline">{externals} expresión(es) n8n</Badge>}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground uppercase">Avisos</p>
        {props.issues.length === 0 ? (
          <p className="text-xs text-muted-foreground">Sin avisos.</p>
        ) : (
          <ul className="space-y-1">
            {props.issues.map((issue, i) => (
              <li
                key={i}
                className={cn(
                  "rounded-md px-2 py-1 text-xs",
                  issue.severity === "warning" ? "bg-amber-500/10 text-amber-800 dark:text-amber-300" : "bg-muted",
                )}
              >
                <span className="font-mono text-muted-foreground">L{issue.line}</span> {issue.message}
              </li>
            ))}
          </ul>
        )}
      </div>

      {props.change.baseNumber !== null && props.change.status && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground uppercase">Cambios desde v{props.change.baseNumber}</p>
          {props.change.status === "unchanged" && <p className="text-xs text-muted-foreground">Sin cambios.</p>}
          {props.change.status === "added" && <p className="text-xs text-emerald-700">Sección nueva.</p>}
          {props.change.status === "modified" && (
            <WordDiff before={props.change.before} after={props.text} className="max-h-64 rounded-lg bg-muted/40 p-2" />
          )}
        </div>
      )}

      {props.sectionKey && (
        <div className="space-y-1.5 border-t pt-4">
          <p className="text-xs font-medium text-muted-foreground uppercase">Organización</p>
          <MetaEditor key={props.sectionKey} agentId={props.agentId} sectionKey={props.sectionKey} meta={props.meta} onMetaSaved={props.onMetaSaved} />
        </div>
      )}
    </div>
  );
}
