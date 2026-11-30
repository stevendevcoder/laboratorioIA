"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { LanguageDescription } from "@codemirror/language";
import { StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  MatchDecorator,
  ViewPlugin,
  lineNumbers,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { TextMatch } from "@/lib/prompts/find";

const codeLanguages = [
  LanguageDescription.of({ name: "json", alias: ["jsonc", "json5"], load: async () => json() }),
];

const known = Decoration.mark({ class: "cm-var-known" });
const unknown = Decoration.mark({ class: "cm-var-unknown" });
const external = Decoration.mark({ class: "cm-var-external" });

function variableHighlighter(knownNames: Set<string>) {
  const matcher = new MatchDecorator({
    regexp: /\{\{\s*(\$[^}]*|[A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g,
    decoration: (match) => (match[1].startsWith("$") ? external : knownNames.has(match[1]) ? known : unknown),
  });
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = matcher.createDeco(view);
      }
      update(update: ViewUpdate) {
        this.decorations = matcher.updateDeco(update, this.decorations);
      }
    },
    { decorations: (v) => v.decorations },
  );
}

// ─── Text search highlights (driven by the workspace's search bar) ───────────

const findMatch = Decoration.mark({ class: "cm-find-match" });
const findActive = Decoration.mark({ class: "cm-find-active" });
const setFindHighlights = StateEffect.define<{ ranges: TextMatch[]; active: TextMatch | null }>();

const findHighlights = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    let next = decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setFindHighlights)) continue;
      const length = tr.state.doc.length;
      const { ranges, active } = effect.value;
      next = Decoration.set(
        ranges
          .filter((r) => r.from < r.to && r.to <= length)
          .map((r) => (active && r.from === active.from && r.to === active.to ? findActive : findMatch).range(r.from, r.to)),
        true,
      );
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const theme = EditorView.theme({
  "&": { fontSize: "13px", height: "100%" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-geist-mono), ui-monospace, monospace", lineHeight: "1.55" },
  ".cm-content": { padding: "12px 0" },
  ".cm-gutters": { backgroundColor: "transparent", border: "none", color: "var(--muted-foreground)" },
  ".cm-var-known": { backgroundColor: "color-mix(in oklch, #16a34a 16%, transparent)", color: "#15803d", borderRadius: "3px" },
  ".cm-var-unknown": {
    backgroundColor: "color-mix(in oklch, #dc2626 14%, transparent)",
    color: "#b91c1c",
    borderRadius: "3px",
    textDecoration: "underline wavy #dc2626",
  },
  ".cm-var-external": { backgroundColor: "color-mix(in oklch, #d97706 16%, transparent)", color: "#b45309", borderRadius: "3px" },
  ".cm-find-match": { backgroundColor: "color-mix(in oklch, #facc15 45%, transparent)", borderRadius: "2px" },
  ".cm-find-active": {
    backgroundColor: "#f97316",
    color: "#fff",
    borderRadius: "2px",
    boxShadow: "0 0 0 1px #c2410c",
  },
});

type Props = {
  /** Text loaded on mount. The editor is uncontrolled: change its React `key` to load new text. */
  initialValue: string;
  onChange: (value: string) => void;
  knownVariables: string[];
  /** Document line number of the first line, so a single section shows real line numbers. */
  firstLineNumber?: number;
  className?: string;
  autoFocus?: boolean;
  /** Search matches to highlight, as offsets in this editor's text. */
  highlights?: TextMatch[];
  /** The current match: highlighted more strongly and selected. */
  activeHighlight?: TextMatch | null;
  /** Changes every time the user navigates to a match, so the editor scrolls to it even if it is the same one. */
  jumpKey?: number;
  /** Gives the parent the CodeMirror view (to focus it, for example). */
  onView?: (view: EditorView | null) => void;
};

export function MarkdownEditor({
  initialValue,
  onChange,
  knownVariables,
  firstLineNumber = 1,
  className,
  autoFocus,
  highlights,
  activeHighlight = null,
  jumpKey = 0,
  onView,
}: Props) {
  const knownKey = knownVariables.join("|");
  const [view, setView] = useState<EditorView | null>(null);
  const lastJump = useRef<number | null>(null);
  const onViewRef = useRef(onView);
  useEffect(() => {
    onViewRef.current = onView;
  });

  const extensions = useMemo(
    () => [
      markdown({ base: markdownLanguage, codeLanguages }),
      EditorView.lineWrapping,
      lineNumbers({ formatNumber: (n) => String(n + firstLineNumber - 1) }),
      variableHighlighter(new Set(knownKey.split("|").filter(Boolean))),
      findHighlights,
      theme,
    ],
    [knownKey, firstLineNumber],
  );

  useEffect(() => {
    onViewRef.current?.(view);
    return () => onViewRef.current?.(null);
  }, [view]);

  // Keep the highlights in sync with the search bar.
  useEffect(() => {
    if (!view) return;
    view.dispatch({ effects: setFindHighlights.of({ ranges: highlights ?? [], active: activeHighlight }) });
  }, [view, highlights, activeHighlight]);

  // Scroll to and select the current match when the user navigates (or when this editor opens on it).
  useEffect(() => {
    if (!view || !activeHighlight || lastJump.current === jumpKey) return;
    const length = view.state.doc.length;
    if (activeHighlight.to > length) return;
    lastJump.current = jumpKey;
    view.dispatch({
      selection: { anchor: activeHighlight.from, head: activeHighlight.to },
      effects: EditorView.scrollIntoView(activeHighlight.from, { y: "center" }),
    });
  }, [view, activeHighlight, jumpKey]);

  return (
    <CodeMirror
      className={className}
      value={initialValue}
      height="100%"
      extensions={extensions}
      onChange={onChange}
      onCreateEditor={(created) => setView(created)}
      autoFocus={autoFocus}
      basicSetup={{
        lineNumbers: false,
        foldGutter: false,
        highlightActiveLine: true,
        highlightActiveLineGutter: true,
        // The workspace has its own search bar (Ctrl+F), which also searches other sections.
        searchKeymap: false,
        highlightSelectionMatches: false,
      }}
    />
  );
}
