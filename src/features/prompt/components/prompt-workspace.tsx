"use client";

import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CircleCheck, CloudUpload, Eye, FileCode2, ListTree, Loader2, PencilLine, Save, Search, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { diffPromptSections } from "@/lib/prompts/diff";
import { lintPrompt } from "@/lib/prompts/lint";
import { buildOutline, searchOutline } from "@/lib/prompts/outline";
import {
  deleteSection,
  duplicateSection,
  insertSection,
  moveSection,
  normalizeEol,
  parsePrompt,
  renameSection,
  replacePreamble,
  replaceSectionContent,
  type ParsedPrompt,
} from "@/lib/prompts/sections";
import { getPromptFileHashAction, readPromptFileAction, savePromptFileAction } from "../actions";
import { AssembledDialog, type CostModel } from "./assembled-dialog";
import { MarkdownEditor } from "./markdown-editor";
import { MarkdownPreview } from "./markdown-preview";
import { SectionDetails, type SectionMetaValue } from "./section-details";
import { UploadPromptButton } from "./upload-prompt-button";
import { PREAMBLE_KEY, SectionTree, type SectionActions } from "./section-tree";
import { ConfirmDialog, SaveVersionDialog, TitleDialog } from "./workspace-dialogs";

type Props = {
  agentId: string;
  variantId: string;
  variantName: string;
  filePath: string;
  initialContent: string;
  initialHash: string;
  base: { id: string; number: number; content: string } | null;
  knownVariables: string[];
  sectionMeta: Record<string, SectionMetaValue>;
  models: CostModel[];
  copPerUsd: number | null;
};

type SaveState = "saved" | "dirty" | "saving" | "conflict" | "error";
type TitleRequest = { mode: "rename" | "child" | "after"; key: string; initial: string } | null;

const EMPTY_META: SectionMetaValue = { tags: [], color: null, notes: "" };
const approx = (text: string) => Math.ceil(text.length / 4);
const toLf = (text: string) => normalizeEol(text, "\n");

function sectionText(parsed: ParsedPrompt, key: string): { text: string; line: number } {
  if (key === PREAMBLE_KEY) return { text: toLf(parsed.preamble), line: 1 };
  const section = parsed.sections.find((s) => s.key === key);
  return section ? { text: toLf(section.heading + section.body), line: section.line } : { text: "", line: 1 };
}

/** Key of the section that contains a document offset (or the preamble). */
function keyAtOffset(parsed: ParsedPrompt, offset: number): string {
  let key = PREAMBLE_KEY;
  for (const s of parsed.sections) if (s.start <= offset) key = s.key;
  return key === PREAMBLE_KEY && parsed.preamble === "" && parsed.sections[0] ? parsed.sections[0].key : key;
}

function initialKey(parsed: ParsedPrompt) {
  return parsed.preamble.trim() !== "" || parsed.sections.length === 0 ? PREAMBLE_KEY : parsed.sections[0].key;
}

export function PromptWorkspace(props: Props) {
  const router = useRouter();
  const [content, setContent] = useState(props.initialContent);
  const contentRef = useRef(props.initialContent);
  const hashRef = useRef(props.initialHash);
  const savingRef = useRef(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");

  const firstParsed = useMemo(() => parsePrompt(props.initialContent), [props.initialContent]);
  const [selectedKey, setSelectedKey] = useState(() => initialKey(firstParsed));
  const [editor, setEditor] = useState(() => ({ session: 0, ...sectionText(firstParsed, initialKey(firstParsed)) }));
  const [view, setView] = useState<"sections" | "document">("sections");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [meta, setMeta] = useState(props.sectionMeta);
  const [counter, setCounter] = useState<(text: string) => number>(() => approx);
  const [titleRequest, setTitleRequest] = useState<TitleRequest>(null);
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Load the tokenizer lazily: it weighs a few MB and is only needed here.
  useEffect(() => {
    let alive = true;
    import("@/lib/prompts/tokens").then((m) => alive && setCounter(() => m.approxTokens));
    return () => {
      alive = false;
    };
  }, []);

  const parsed = useMemo(() => parsePrompt(content), [content]);
  const deferred = useDeferredValue(content);
  const deferredParsed = useMemo(() => parsePrompt(deferred), [deferred]);
  const known = useMemo(() => new Set(props.knownVariables), [props.knownVariables]);
  const issues = useMemo(
    () => lintPrompt(deferred, { knownVariables: known, longSectionTokens: 4000, countTokens: counter }, deferredParsed),
    [deferred, deferredParsed, known, counter],
  );
  const baseDiff = useMemo(() => (props.base ? diffPromptSections(props.base.content, deferred) : null), [props.base, deferred]);
  const changes = useMemo(
    () => Object.fromEntries((baseDiff?.sections ?? []).map((s) => [s.key, s.status])),
    [baseDiff],
  );
  const outline = useMemo(() => buildOutline(deferredParsed, counter, issues, changes), [deferredParsed, counter, issues, changes]);
  const visibleKeys = useMemo(() => searchOutline(deferredParsed, query), [deferredParsed, query]);
  const colors = useMemo(() => Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, v.color])), [meta]);

  const openSection = useCallback((key: string, source: string) => {
    const p = parsePrompt(source);
    const target = key === PREAMBLE_KEY || p.sections.some((s) => s.key === key) ? key : initialKey(p);
    setSelectedKey(target);
    setEditor((e) => ({ session: e.session + 1, ...sectionText(p, target) }));
  }, []);

  const applyContent = useCallback((next: string) => {
    contentRef.current = next;
    setContent(next);
    setSaveState((s) => (s === "conflict" ? s : "dirty"));
  }, []);

  // ── Saving ───────────────────────────────────────────────────────────────
  const save = useCallback(
    async (force = false) => {
      if (savingRef.current) return;
      savingRef.current = true;
      setSaveState("saving");
      const sent = contentRef.current;
      const result = await savePromptFileAction({ variantId: props.variantId, content: sent, expectedHash: force ? null : hashRef.current });
      savingRef.current = false;
      if (!result.ok) {
        setSaveState("error");
        toast.error(result.error);
        return;
      }
      if ("conflict" in result.data) {
        setSaveState("conflict");
        return;
      }
      hashRef.current = result.data.hash;
      setSaveState(contentRef.current === sent ? "saved" : "dirty");
    },
    [props.variantId],
  );

  useEffect(() => {
    if (saveState !== "dirty") return;
    const timer = setTimeout(() => void save(), 1200);
    return () => clearTimeout(timer);
  }, [content, saveState, save]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const loadFromDisk = useCallback(async () => {
    const result = await readPromptFileAction(props.variantId);
    if (!result.ok) return void toast.error(result.error);
    contentRef.current = result.data.content;
    hashRef.current = result.data.hash;
    setContent(result.data.content);
    setSaveState("saved");
    openSection(selectedKey, result.data.content);
  }, [props.variantId, openSection, selectedKey]);

  // Detect edits made outside the app (for example in VS Code).
  useEffect(() => {
    const timer = setInterval(async () => {
      if (savingRef.current || saveState === "saving" || saveState === "conflict") return;
      const result = await getPromptFileHashAction(props.variantId);
      if (!result.ok || !result.data.hash || result.data.hash === hashRef.current) return;
      if (saveState === "saved") {
        await loadFromDisk();
        toast.info("Se cargaron cambios hechos en el archivo fuera del editor.");
      } else {
        setSaveState("conflict");
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [props.variantId, saveState, loadFromDisk]);

  // ── Editing ──────────────────────────────────────────────────────────────
  function onSectionEdit(text: string) {
    const current = contentRef.current;
    const before = parsePrompt(current);
    const isPreamble = selectedKey === PREAMBLE_KEY;
    const section = isPreamble ? null : before.sections.find((s) => s.key === selectedKey);
    if (!isPreamble && !section) return openSection(initialKey(before), current);

    const next = isPreamble ? replacePreamble(current, text) : replaceSectionContent(current, selectedKey, text);
    const after = parsePrompt(next);
    const start = section?.start ?? 0;
    const same = (raw: string) => {
      const lf = toLf(raw);
      return lf === text || lf === `${text}\n`;
    };

    let consistent: boolean;
    let newKey = selectedKey;
    if (isPreamble) {
      consistent = same(after.preamble);
    } else {
      const moved = after.sections.find((s) => s.start === start);
      consistent = !!moved && same(moved.heading + moved.body);
      if (moved) newKey = moved.key;
    }

    applyContent(next);
    if (!consistent) {
      openSection(keyAtOffset(after, start), next);
      toast.info("La estructura de secciones cambió; el árbol se actualizó.");
    } else if (newKey !== selectedKey) {
      setSelectedKey(newKey);
    }
  }

  function onDocumentEdit(text: string) {
    const p = parsePrompt(contentRef.current);
    applyContent(p.bom + normalizeEol(text, p.eol));
  }

  function structural(next: string, selectKey?: string) {
    applyContent(next);
    openSection(selectKey ?? selectedKey, next);
  }

  function newSectionKey(next: string, offset: number, title: string) {
    const p = parsePrompt(next);
    return p.sections.find((s) => s.start >= offset && s.title === title.trim())?.key;
  }

  const actions: SectionActions = {
    onRename: (key) => setTitleRequest({ mode: "rename", key, initial: parsed.sections.find((s) => s.key === key)?.title ?? "" }),
    onAddChild: (key) => setTitleRequest({ mode: "child", key, initial: "" }),
    onAddAfter: (key) => setTitleRequest({ mode: "after", key, initial: "" }),
    onDuplicate: (key) => {
      const s = parsed.sections.find((x) => x.key === key);
      if (!s) return;
      const next = duplicateSection(contentRef.current, key);
      structural(next, newSectionKey(next, s.subtreeEnd, `${s.title} (copia)`));
    },
    onDelete: (key) => setDeleteKey(key),
    onMove: (key, toIndex) => structural(moveSection(contentRef.current, key, toIndex)),
  };

  function submitTitle(title: string) {
    if (!titleRequest) return;
    const current = contentRef.current;
    const ref = parsed.sections.find((s) => s.key === titleRequest.key);
    if (!ref) return setTitleRequest(null);
    if (titleRequest.mode === "rename") {
      const next = renameSection(current, ref.key, title);
      structural(next, keyAtOffset(parsePrompt(next), ref.start));
    } else {
      const next = insertSection(current, titleRequest.mode === "child" ? { inside: ref.key } : { after: ref.key }, title);
      structural(next, newSectionKey(next, ref.subtreeEnd, title));
    }
    setTitleRequest(null);
  }

  function confirmDelete() {
    if (!deleteKey) return;
    const s = parsed.sections.find((x) => x.key === deleteKey);
    const next = deleteSection(contentRef.current, deleteKey);
    setDeleteKey(null);
    structural(next, s ? keyAtOffset(parsePrompt(next), Math.max(0, s.start - 1)) : undefined);
  }

  function toggle(key: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function switchView(next: "sections" | "document") {
    setView(next);
    if (next === "sections") openSection(selectedKey, contentRef.current);
    else setEditor((e) => ({ session: e.session + 1, text: toLf(contentRef.current.replace(/^﻿/, "")), line: 1 }));
  }

  // ── Derived display values ───────────────────────────────────────────────
  const selectedSection = parsed.sections.find((s) => s.key === selectedKey);
  const node = selectedKey === PREAMBLE_KEY ? null : outline.nodes[selectedKey];
  const currentText = sectionText(parsed, selectedKey).text;
  const sectionIssues = issues.filter((i) => (selectedKey === PREAMBLE_KEY ? i.sectionKey === null : i.sectionKey === selectedKey));
  const baseSection = baseDiff?.sections.find((s) => s.key === selectedKey);
  const warnings = issues.filter((i) => i.severity !== "info").length;

  const statusBadge = {
    saved: { icon: CircleCheck, text: "Guardado", className: "text-emerald-700" },
    dirty: { icon: PencilLine, text: "Cambios sin guardar", className: "text-muted-foreground" },
    saving: { icon: Loader2, text: "Guardando…", className: "text-muted-foreground [&_svg]:animate-spin" },
    conflict: { icon: TriangleAlert, text: "Conflicto", className: "text-destructive" },
    error: { icon: TriangleAlert, text: "Error al guardar", className: "text-destructive" },
  }[saveState];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="font-mono">
          {props.variantName} · prompts/{props.filePath}
        </Badge>
        {props.base ? (
          <Badge variant="outline">
            Basado en v{props.base.number}
            {baseDiff && baseDiff.counts.added + baseDiff.counts.modified + baseDiff.counts.removed > 0 && " · con cambios"}
          </Badge>
        ) : (
          <Badge variant="outline">Sin versiones guardadas</Badge>
        )}
        <span className={cn("flex items-center gap-1 text-xs", statusBadge.className)}>
          <statusBadge.icon className="size-3.5" /> {statusBadge.text}
        </span>
        <span className="text-xs text-muted-foreground">
          ≈{formatNumber(outline.totalTokens)} tokens · {parsed.sections.length} secciones
          {warnings > 0 && ` · ${warnings} avisos`}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => switchView(view === "sections" ? "document" : "sections")}>
            {view === "sections" ? <FileCode2 /> : <ListTree />}
            {view === "sections" ? "Documento completo" : "Vista por secciones"}
          </Button>
          <AssembledDialog agentId={props.agentId} getContent={() => contentRef.current} models={props.models} copPerUsd={props.copPerUsd}>
            <Button variant="outline" size="sm">
              <Sparkles /> Vista ensamblada
            </Button>
          </AssembledDialog>
          <Button variant="outline" size="sm" onClick={() => void save()} disabled={saveState === "saving"}>
            <CloudUpload /> Guardar archivo
          </Button>
          <UploadPromptButton
            variantId={props.variantId}
            variantName={props.variantName}
            beforeUpload={async () => {
              if (contentRef.current !== "" && saveState !== "saved" && saveState !== "conflict") await save();
            }}
            onUploaded={async () => {
              await loadFromDisk();
              startTransition(() => router.refresh());
            }}
          />
          <SaveVersionDialog
            variantId={props.variantId}
            getContent={() => contentRef.current}
            getHash={() => hashRef.current}
            onSaved={(hash, number, sent) => {
              hashRef.current = hash;
              setSaveState(contentRef.current === sent ? "saved" : "dirty");
              toast.success(`Versión v${number} guardada.`);
              startTransition(() => router.refresh());
            }}
          >
            <Button size="sm">
              <Save /> Guardar versión
            </Button>
          </SaveVersionDialog>
        </div>
      </div>

      {saveState === "conflict" && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>El archivo cambió fuera del editor</AlertTitle>
          <AlertDescription>
            <p>Alguien (por ejemplo VS Code) modificó prompts/{props.filePath} mientras tenías cambios sin guardar.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void loadFromDisk()}>
                Cargar la versión del disco (descarta mis cambios)
              </Button>
              <Button size="sm" variant="destructive" onClick={() => void save(true)}>
                Sobrescribir el disco con mis cambios
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {view === "document" ? (
        <div className="h-[calc(100vh-14rem)] min-h-96 overflow-hidden rounded-xl ring-1 ring-foreground/10">
          <MarkdownEditor key={`doc-${editor.session}`} initialValue={editor.text} onChange={onDocumentEdit} knownVariables={props.knownVariables} />
        </div>
      ) : (
        <div className="grid gap-3 lg:h-[calc(100vh-14rem)] lg:min-h-96 lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)_minmax(240px,300px)]">
          <aside className="flex min-h-0 flex-col gap-2 rounded-xl p-2 ring-1 ring-foreground/10 max-lg:max-h-96">
            <div className="relative">
              <Search className="absolute top-2 left-2 size-4 text-muted-foreground" />
              <Input placeholder="Buscar en el prompt…" className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {parsed.sections.length === 0 && !parsed.preamble ? (
                <p className="p-2 text-sm text-muted-foreground">El archivo está vacío.</p>
              ) : (
                <SectionTree
                  outline={outline}
                  hasPreamble={parsed.preamble.trim() !== ""}
                  selectedKey={selectedKey}
                  onSelect={(key) => openSection(key, contentRef.current)}
                  visibleKeys={visibleKeys}
                  collapsed={collapsed}
                  onToggle={toggle}
                  colors={colors}
                  actions={actions}
                />
              )}
              {visibleKeys && visibleKeys.size === 0 && <p className="p-2 text-sm text-muted-foreground">Sin resultados.</p>}
            </div>
          </aside>

          <section className="flex min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-xl ring-1 ring-foreground/10">
            <div className="flex items-center gap-2 border-b px-3 py-2">
              <p className="min-w-0 flex-1 truncate text-sm font-medium">
                {selectedKey === PREAMBLE_KEY ? "Inicio del prompt" : (selectedSection?.title ?? "")}
              </p>
              <div className="flex rounded-lg bg-muted p-0.5">
                <Button size="xs" variant={mode === "edit" ? "secondary" : "ghost"} onClick={() => setMode("edit")}>
                  <PencilLine /> Editar
                </Button>
                <Button size="xs" variant={mode === "preview" ? "secondary" : "ghost"} onClick={() => setMode("preview")}>
                  <Eye /> Vista previa
                </Button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {mode === "edit" ? (
                <MarkdownEditor
                  key={`section-${editor.session}`}
                  initialValue={editor.text}
                  firstLineNumber={editor.line}
                  onChange={onSectionEdit}
                  knownVariables={props.knownVariables}
                />
              ) : (
                <div className="p-4">
                  <MarkdownPreview content={currentText} />
                </div>
              )}
            </div>
          </section>

          <aside className="min-h-0 overflow-y-auto rounded-xl p-3 ring-1 ring-foreground/10">
            <SectionDetails
              agentId={props.agentId}
              sectionKey={selectedKey === PREAMBLE_KEY ? null : selectedKey}
              title={selectedKey === PREAMBLE_KEY ? "Inicio del prompt" : (node?.title ?? "")}
              line={selectedSection?.line ?? 1}
              level={selectedSection?.level ?? null}
              ownTokens={node ? node.ownTokens : outline.preambleTokens}
              subtreeTokens={node ? node.subtreeTokens : outline.preambleTokens}
              totalTokens={outline.totalTokens}
              text={currentText}
              knownVariables={known}
              issues={sectionIssues}
              meta={meta[selectedKey] ?? EMPTY_META}
              onMetaSaved={(key, value) => setMeta((m) => ({ ...m, [key]: value }))}
              change={{
                status: selectedKey === PREAMBLE_KEY ? (baseDiff?.preamble.status === "removed" ? "modified" : (baseDiff?.preamble.status ?? null)) : (baseSection?.status === "removed" ? null : (baseSection?.status ?? null)),
                before: selectedKey === PREAMBLE_KEY ? (baseDiff?.preamble.before ?? "") : (baseSection?.before ?? ""),
                baseNumber: props.base?.number ?? null,
              }}
            />
          </aside>
        </div>
      )}

      <TitleDialog
        open={titleRequest !== null}
        title={titleRequest?.mode === "rename" ? "Renombrar sección" : titleRequest?.mode === "child" ? "Nueva subsección" : "Nueva sección"}
        initial={titleRequest?.initial ?? ""}
        onCancel={() => setTitleRequest(null)}
        onSubmit={submitTitle}
      />
      <ConfirmDialog
        open={deleteKey !== null}
        title="¿Eliminar la sección?"
        description="Se elimina la sección con todas sus subsecciones. Puedes recuperarla desde una versión guardada."
        confirmLabel="Eliminar"
        onCancel={() => setDeleteKey(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
