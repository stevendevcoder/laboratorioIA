"use client";

import type { RefObject } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, TextSearch, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";
import { MAX_MATCHES } from "@/lib/prompts/find";
import { cn } from "@/lib/utils";

type Props = {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (query: string) => void;
  matchCase: boolean;
  onMatchCaseChange: (matchCase: boolean) => void;
  total: number;
  /** Index of the current match, or -1. */
  index: number;
  /** Where the current match is (section title), shown next to the counter. */
  location: string | null;
  onNext: () => void;
  onPrevious: () => void;
  /** Escape: hand the focus to the editor, with the current match selected. */
  onEscape: () => void;
};

/** Exact-text search over the whole prompt, with match navigation (Enter / Shift+Enter). */
export function FindBar({
  inputRef,
  query,
  onQueryChange,
  matchCase,
  onMatchCaseChange,
  total,
  index,
  location,
  onNext,
  onPrevious,
  onEscape,
}: Props) {
  const hasQuery = query !== "";
  const counter = !hasQuery
    ? null
    : total === 0
      ? "Sin coincidencias"
      : `${formatNumber(index + 1)} de ${formatNumber(total)}${total >= MAX_MATCHES ? "+" : ""}`;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl px-2 py-1.5 ring-1 ring-foreground/10">
      <div className="relative min-w-56 flex-1 sm:max-w-md">
        <TextSearch className="absolute top-2 left-2 size-4 text-muted-foreground" />
        <Input
          ref={inputRef}
          placeholder="Buscar texto exacto en todo el prompt… (Ctrl+F)"
          aria-label="Buscar texto exacto en todo el prompt"
          className="pl-8"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.shiftKey) onPrevious();
              else onNext();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onEscape();
            }
          }}
        />
      </div>
      <Button
        size="icon-sm"
        variant={matchCase ? "secondary" : "ghost"}
        aria-pressed={matchCase}
        title={matchCase ? "Distingue mayúsculas y minúsculas (clic para ignorarlas)" : "Ignora mayúsculas y minúsculas (clic para distinguirlas)"}
        onClick={() => onMatchCaseChange(!matchCase)}
      >
        <CaseSensitive />
      </Button>
      <span
        className={cn("min-w-0 text-xs tabular-nums", hasQuery && total === 0 ? "text-destructive" : "text-muted-foreground")}
        aria-live="polite"
      >
        {counter}
        {location && total > 0 && <span className="ml-1">· en «{location}»</span>}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <Button size="icon-sm" variant="ghost" disabled={total === 0} onClick={onPrevious} title="Anterior (Shift+Enter)" aria-label="Coincidencia anterior">
          <ChevronUp />
        </Button>
        <Button size="icon-sm" variant="ghost" disabled={total === 0} onClick={onNext} title="Siguiente (Enter)" aria-label="Coincidencia siguiente">
          <ChevronDown />
        </Button>
        <Button size="icon-sm" variant="ghost" disabled={!hasQuery} onClick={() => onQueryChange("")} title="Limpiar búsqueda" aria-label="Limpiar búsqueda">
          <X />
        </Button>
      </div>
    </div>
  );
}
