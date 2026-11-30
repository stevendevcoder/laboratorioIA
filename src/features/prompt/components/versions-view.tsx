"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowRightLeft, ChevronRight, MoreHorizontal, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/format";
import { PROMPT_STATUS_LABELS, type PromptStatusName } from "@/lib/labels";
import type { PromptDiff, SectionChange } from "@/lib/prompts/diff";
import { cn } from "@/lib/utils";
import { restoreVersionAction, setVersionStatusAction } from "../actions";
import { ConfirmDialog } from "./workspace-dialogs";
import { WordDiff } from "./word-diff";

type VersionRow = { id: string; number: number; status: PromptStatusName; changeNote: string; createdAt: string };

type Props = {
  variantId: string;
  hasWorkingFile: boolean;
  baseVersionId: string | null;
  versions: VersionRow[];
  compare: { a: string; b: string; aLabel: string; bLabel: string; diff: PromptDiff } | null;
};

const STATUS_VARIANT: Record<PromptStatusName, "default" | "secondary" | "outline"> = {
  PRODUCTION: "default",
  CANDIDATE: "secondary",
  DRAFT: "outline",
};

const CHANGE_LABEL = { added: "Nueva", removed: "Eliminada", modified: "Modificada", unchanged: "Sin cambios" } as const;
const CHANGE_CLASS = {
  added: "bg-emerald-500/15 text-emerald-700",
  removed: "bg-red-500/15 text-red-700",
  modified: "bg-sky-500/15 text-sky-700",
  unchanged: "bg-muted text-muted-foreground",
} as const;

function ChangeRow({ change }: { change: Pick<SectionChange, "title" | "level" | "status" | "before" | "after"> }) {
  const [open, setOpen] = useState(change.status !== "unchanged");
  return (
    <li className="rounded-lg ring-1 ring-foreground/10">
      <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" onClick={() => setOpen(!open)}>
        <ChevronRight className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")} />
        <span className="font-mono text-xs text-muted-foreground">{"#".repeat(change.level)}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{change.title || "(sin título)"}</span>
        <span className={cn("rounded px-1.5 py-0.5 text-xs", CHANGE_CLASS[change.status])}>{CHANGE_LABEL[change.status]}</span>
      </button>
      {open && (
        <div className="border-t p-3">
          <WordDiff before={change.before} after={change.after} className="max-h-[32rem]" />
        </div>
      )}
    </li>
  );
}

export function VersionsView({ variantId, hasWorkingFile, baseVersionId, versions, compare }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [showUnchanged, setShowUnchanged] = useState(false);

  const options: Record<string, string> = {
    ...(hasWorkingFile ? { working: "Copia de trabajo (archivo)" } : {}),
    ...Object.fromEntries(versions.map((v) => [v.id, `v${v.number} · ${PROMPT_STATUS_LABELS[v.status]}`])),
  };

  function setCompare(a: string, b: string) {
    router.push(`${pathname}?a=${a}&b=${b}`);
  }

  function setStatus(versionId: string, status: PromptStatusName) {
    startTransition(async () => {
      const result = await setVersionStatusAction({ versionId, status });
      if (result.ok) toast.success(`Estado cambiado a ${PROMPT_STATUS_LABELS[status].toLowerCase()}.`);
      else toast.error(result.error);
    });
  }

  function restore() {
    if (!restoreId) return;
    const id = restoreId;
    setRestoreId(null);
    startTransition(async () => {
      const result = await restoreVersionAction({ variantId, versionId: id });
      if (result.ok) toast.success(`La copia de trabajo ahora es la v${result.data.number}. Guarda una versión nueva cuando la cambies.`);
      else toast.error(result.error);
    });
  }

  if (versions.length === 0) {
    return (
      <EmptyState
        title="Este agente aún no tiene versiones"
        description="Vincula un archivo en la pestaña Prompt; el contenido se guarda como v1. Después usa «Guardar versión» en el editor."
      />
    );
  }

  const changes = compare
    ? [
        ...(compare.diff.preamble.status !== "unchanged"
          ? [{ title: "Inicio (antes del primer título)", level: 0, ...compare.diff.preamble }]
          : []),
        ...compare.diff.sections,
      ].filter((c) => showUnchanged || c.status !== "unchanged")
    : [];

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(320px,420px)_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Versiones</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {versions.map((v, index) => (
              <li key={v.id} className="flex items-start gap-2 rounded-lg p-2 ring-1 ring-foreground/10">
                <span className="mt-0.5 font-mono text-sm font-semibold">v{v.number}</span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={STATUS_VARIANT[v.status]}>{PROMPT_STATUS_LABELS[v.status]}</Badge>
                    {v.id === baseVersionId && <Badge variant="outline">Base de la copia de trabajo</Badge>}
                  </div>
                  <p className="text-sm break-words">{v.changeNote}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(v.createdAt)}</p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Acciones" disabled={pending} />}>
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    {/* Base UI requires a GroupLabel to live inside a Menu.Group. */}
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Estado</DropdownMenuLabel>
                      {(Object.keys(PROMPT_STATUS_LABELS) as PromptStatusName[]).map((status) => (
                        <DropdownMenuItem key={status} disabled={status === v.status} onClick={() => setStatus(v.id, status)}>
                          Marcar como {PROMPT_STATUS_LABELS[status].toLowerCase()}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    {versions[index + 1] && (
                      <DropdownMenuItem onClick={() => setCompare(versions[index + 1].id, v.id)}>
                        <ArrowRightLeft /> Comparar con v{versions[index + 1].number}
                      </DropdownMenuItem>
                    )}
                    {hasWorkingFile && (
                      <DropdownMenuItem onClick={() => setCompare(v.id, "working")}>
                        <ArrowRightLeft /> Comparar con la copia de trabajo
                      </DropdownMenuItem>
                    )}
                    {hasWorkingFile && (
                      <DropdownMenuItem onClick={() => setRestoreId(v.id)}>
                        <RotateCcw /> Restaurar como copia de trabajo
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Solo puede haber una versión en producción: al marcar otra, la anterior pasa a candidata.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Comparar</CardTitle>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {(["a", "b"] as const).map((side) => (
              <Select
                key={side}
                value={compare?.[side] ?? null}
                items={options}
                onValueChange={(value) => {
                  if (!value) return;
                  const a = side === "a" ? value : (compare?.a ?? versions[1]?.id ?? versions[0].id);
                  const b = side === "b" ? value : (compare?.b ?? versions[0].id);
                  setCompare(a, b);
                }}
              >
                <SelectTrigger className="w-64">
                  <SelectValue placeholder={side === "a" ? "Antes" : "Después"} />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(options).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}
            <label className="ml-auto flex items-center gap-2 text-sm">
              <Switch checked={showUnchanged} onCheckedChange={setShowUnchanged} /> Mostrar sin cambios
            </label>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {!compare ? (
            <p className="text-sm text-muted-foreground">Elige dos versiones para ver qué secciones cambiaron.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="font-medium">
                  {compare.aLabel} → {compare.bLabel}:
                </span>
                {(["modified", "added", "removed", "unchanged"] as const).map((status) => (
                  <span key={status} className={cn("rounded px-1.5 py-0.5", CHANGE_CLASS[status])}>
                    {compare.diff.counts[status]} {CHANGE_LABEL[status].toLowerCase()}
                  </span>
                ))}
                {compare.diff.reordered && <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-700">Orden cambiado</span>}
              </div>
              {changes.length === 0 ? (
                <p className="text-sm text-muted-foreground">No hay diferencias.</p>
              ) : (
                <ul className="space-y-2">
                  {changes.map((change, i) => (
                    <ChangeRow key={`${change.title}-${i}`} change={change} />
                  ))}
                </ul>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={restoreId !== null}
        title="¿Restaurar esta versión?"
        description="El archivo de trabajo se reemplaza por el contenido de esta versión. Los cambios no guardados como versión se pierden."
        confirmLabel="Restaurar"
        onCancel={() => setRestoreId(null)}
        onConfirm={restore}
      />
    </div>
  );
}
