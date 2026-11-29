"use client";

import { useMemo } from "react";
import { diffWordsWithSpace } from "diff";

/** Inline word-level diff: removed text struck through in red, added text in green. */
export function WordDiff({ before, after, className }: { before: string; after: string; className?: string }) {
  const parts = useMemo(() => diffWordsWithSpace(before, after), [before, after]);
  return (
    <pre className={`overflow-auto font-mono text-xs leading-relaxed whitespace-pre-wrap ${className ?? ""}`}>
      {parts.map((part, i) =>
        part.added ? (
          <ins key={i} className="rounded-sm bg-emerald-500/15 text-emerald-700 no-underline dark:text-emerald-400">
            {part.value}
          </ins>
        ) : part.removed ? (
          <del key={i} className="rounded-sm bg-red-500/15 text-red-700 dark:text-red-400">
            {part.value}
          </del>
        ) : (
          <span key={i}>{part.value}</span>
        ),
      )}
    </pre>
  );
}
