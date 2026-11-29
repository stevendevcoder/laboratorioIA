"use client";

import { useMemo } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { LanguageDescription } from "@codemirror/language";
import {
  Decoration,
  EditorView,
  MatchDecorator,
  ViewPlugin,
  lineNumbers,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";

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
};

export function MarkdownEditor({ initialValue, onChange, knownVariables, firstLineNumber = 1, className, autoFocus }: Props) {
  const knownKey = knownVariables.join("|");
  const extensions = useMemo(
    () => [
      markdown({ base: markdownLanguage, codeLanguages }),
      EditorView.lineWrapping,
      lineNumbers({ formatNumber: (n) => String(n + firstLineNumber - 1) }),
      variableHighlighter(new Set(knownKey.split("|").filter(Boolean))),
      theme,
    ],
    [knownKey, firstLineNumber],
  );

  return (
    <CodeMirror
      className={className}
      value={initialValue}
      height="100%"
      extensions={extensions}
      onChange={onChange}
      autoFocus={autoFocus}
      basicSetup={{ lineNumbers: false, foldGutter: false, highlightActiveLine: true, highlightActiveLineGutter: true }}
    />
  );
}
