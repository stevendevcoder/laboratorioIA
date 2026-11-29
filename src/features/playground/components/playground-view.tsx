"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Columns3, MessageSquarePlus, RotateCcw, SendHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatCop, formatDateTime, formatNumber, formatUsd } from "@/lib/format";
import { typingDelayMs } from "@/lib/output/parse";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/features/prompt/components/workspace-dialogs";
import {
  createConversationAction,
  deleteConversationAction,
  editMessageAction,
  loadConversationAction,
  regenerateAction,
  sendMessageAction,
  switchBranchAction,
  updateConversationSettingsAction,
} from "../actions";
import type { PlaygroundConversation, PlaygroundMessage, PlaygroundModel, PlaygroundSettings, SectionOption } from "../types";
import { MessageList, TypingBubble, type MessageHandlers } from "./message-list";
import { InspectPromptDialog, RawOutputDialog, SaveCaseDialog } from "./playground-dialogs";
import { PlaygroundSettingsPanel } from "./playground-settings";

type Props = {
  agentId: string;
  conversations: { id: string; title: string; updatedAt: string; messages: number }[];
  initial: PlaygroundConversation | null;
  defaultSettings: PlaygroundSettings;
  models: PlaygroundModel[];
  sources: Record<string, string>;
  sectionsBySource: Record<string, SectionOption[]>;
  copPerUsd: number | null;
};

type ActionView = { ok: true; data: { view: PlaygroundConversation; error: string | null } } | { ok: false; error: string };

export function PlaygroundView(props: Props) {
  const [conversations, setConversations] = useState(props.conversations);
  const [conversation, setConversation] = useState<PlaygroundConversation | null>(props.initial);
  const [settings, setSettings] = useState<PlaygroundSettings>(props.initial?.settings ?? props.defaultSettings);
  const [draft, setDraft] = useState("");
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ messageId: string; shown: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [raw, setRaw] = useState<PlaygroundMessage | null>(null);
  const [caseFrom, setCaseFrom] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const messages = useMemo(() => conversation?.messages ?? [], [conversation]);

  // Reveal the bubbles of a fresh reply one by one, like a person typing.
  useEffect(() => {
    if (!reveal) return;
    const message = messages.find((m) => m.id === reveal.messageId);
    const bubbles = message?.parsed?.bubbles ?? [];
    if (reveal.shown >= bubbles.length) {
      const done = setTimeout(() => setReveal(null), 0);
      return () => clearTimeout(done);
    }
    const timer = setTimeout(
      () => setReveal((r) => (r ? { ...r, shown: r.shown + 1 } : r)),
      typingDelayMs(bubbles[reveal.shown].content),
    );
    return () => clearTimeout(timer);
  }, [reveal, messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, reveal?.shown, optimistic]);

  function showConversation(view: PlaygroundConversation, animate: boolean) {
    const last = view.messages.at(-1);
    setConversation(view);
    setSettings(view.settings);
    window.history.replaceState(null, "", `?c=${view.id}`);
    setConversations((list) => {
      const row = { id: view.id, title: view.title || "Sin título", updatedAt: new Date().toISOString(), messages: view.messages.length };
      return [row, ...list.filter((c) => c.id !== view.id)];
    });
    if (animate && settings.typing && last?.role === "ASSISTANT") setReveal({ messageId: last.id, shown: 0 });
  }

  function handleResult(result: ActionView) {
    setOptimistic(null);
    if (!result.ok) return void toast.error(result.error);
    showConversation(result.data.view, true);
    if (result.data.error) toast.error(result.data.error);
  }

  function updateSettings(patch: Partial<PlaygroundSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (conversation) {
      void updateConversationSettingsAction({ conversationId: conversation.id, settings: next }).then((r) => {
        if (!r.ok) toast.error(r.error);
      });
    }
  }

  function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;
    if (!settings.modelRefId) return void toast.error("Elige un modelo en el panel derecho.");
    setDraft("");
    setOptimistic(content);
    startTransition(async () => {
      let id = conversation?.id;
      if (!id) {
        const created = await createConversationAction({ agentId: props.agentId, settings });
        if (!created.ok) {
          setOptimistic(null);
          return void toast.error(created.error);
        }
        id = created.data.id;
        setConversation(created.data);
      }
      handleResult(await sendMessageAction({ conversationId: id, content }));
    });
  }

  const handlers: MessageHandlers = {
    onEdit: (messageId, content) => startTransition(async () => handleResult(await editMessageAction({ messageId, content }))),
    onRegenerate: (messageId) => startTransition(async () => handleResult(await regenerateAction({ messageId }))),
    onSwitch: (messageId) =>
      conversation &&
      startTransition(async () => {
        const result = await switchBranchAction({ conversationId: conversation.id, messageId });
        if (result.ok) showConversation(result.data, false);
        else toast.error(result.error);
      }),
    onInspect: setInspectId,
    onRaw: setRaw,
    onSaveCase: setCaseFrom,
    onQuickReply: send,
  };

  function open(id: string) {
    startTransition(async () => {
      const result = await loadConversationAction(id);
      if (result.ok) showConversation(result.data, false);
      else toast.error(result.error);
    });
  }

  function reset() {
    setConversation(null);
    setReveal(null);
    window.history.replaceState(null, "", "?");
  }

  function remove() {
    const id = deleteId;
    setDeleteId(null);
    if (!id) return;
    startTransition(async () => {
      const result = await deleteConversationAction(id);
      if (!result.ok) return void toast.error(result.error);
      setConversations((list) => list.filter((c) => c.id !== id));
      if (conversation?.id === id) reset();
    });
  }

  const totals = messages.reduce(
    (acc, m) => {
      if (!m.llm) return acc;
      return {
        cost: acc.cost + (m.llm.costUsd ?? 0),
        unpriced: acc.unpriced || m.llm.costUsd === null,
        input: acc.input + m.llm.inputTokens + m.llm.cacheReadTokens + m.llm.cacheWriteTokens,
        output: acc.output + m.llm.outputTokens,
      };
    },
    { cost: 0, unpriced: false, input: 0, output: 0 },
  );

  const sections = props.sectionsBySource[settings.source] ?? [];

  return (
    <div className="grid gap-3 lg:h-[calc(100vh-11rem)] lg:min-h-[32rem] lg:grid-cols-[220px_minmax(0,1fr)_300px]">
      <aside className="flex min-h-0 flex-col gap-2 rounded-xl p-2 ring-1 ring-foreground/10 max-lg:max-h-64">
        <Button variant="outline" size="sm" onClick={reset}>
          <MessageSquarePlus /> Nueva conversación
        </Button>
        <ul className="min-h-0 flex-1 space-y-px overflow-y-auto">
          {conversations.length === 0 && <li className="p-2 text-xs text-muted-foreground">Sin conversaciones.</li>}
          {conversations.map((c) => (
            <li key={c.id} className="group flex items-center">
              <button
                type="button"
                onClick={() => open(c.id)}
                className={cn(
                  "min-w-0 flex-1 rounded-md px-2 py-1.5 text-left text-sm",
                  conversation?.id === c.id ? "bg-primary/10" : "hover:bg-muted",
                )}
              >
                <span className="block truncate">{c.title || "Sin título"}</span>
                <span className="block text-[11px] text-muted-foreground">{formatDateTime(c.updatedAt)}</span>
              </button>
              <Button variant="ghost" size="icon-xs" className="opacity-0 group-hover:opacity-100" aria-label="Eliminar" onClick={() => setDeleteId(c.id)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <div className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{conversation?.title || "Nueva conversación"}</span>
          {totals.input > 0 && (
            <span className="tabular-nums">
              Entrada {formatNumber(totals.input)} · salida {formatNumber(totals.output)} · {formatUsd(totals.cost)}
              {props.copPerUsd ? ` · ${formatCop(totals.cost * props.copPerUsd)}` : ""}
              {totals.unpriced && " (algunas llamadas sin precio)"}
            </span>
          )}
          {conversation && messages.some((m) => m.role === "USER") && (
            <Button variant="ghost" size="xs" render={<Link href={`/agentes/${props.agentId}/comparador?from=${conversation.id}`} />}>
              <Columns3 /> Comparar modelos
            </Button>
          )}
          {conversation && (
            <Button variant="ghost" size="xs" onClick={reset}>
              <RotateCcw /> Reiniciar
            </Button>
          )}
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {messages.length === 0 && !optimistic && (
            <div className="mx-auto max-w-md pt-12 text-center text-sm text-muted-foreground">
              Escribe como si fueras un cliente. Cada respuesta muestra tokens, costo y latencia, y puedes editar o regenerar desde
              cualquier turno.
            </div>
          )}
          <MessageList messages={messages} handlers={handlers} copPerUsd={props.copPerUsd} reveal={reveal} disabled={pending} />
          {optimistic && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <div className="w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                  {optimistic}
                </div>
              </div>
              <TypingBubble />
            </div>
          )}
          {pending && !optimistic && <TypingBubble />}
          <div ref={bottomRef} />
        </div>
        <form
          className="flex items-end gap-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
            rows={2}
            placeholder="Mensaje del cliente… (Enter envía, Shift+Enter salto de línea)"
            className="min-h-0 resize-none"
          />
          <Button type="submit" size="icon-lg" disabled={pending || !draft.trim()} aria-label="Enviar">
            <SendHorizontal />
          </Button>
        </form>
      </section>

      <aside className="min-h-0 overflow-y-auto rounded-xl p-3 ring-1 ring-foreground/10">
        <PlaygroundSettingsPanel settings={settings} onChange={updateSettings} models={props.models} sources={props.sources} sections={sections} />
      </aside>

      <InspectPromptDialog renderedPromptId={inspectId} onClose={() => setInspectId(null)} />
      <RawOutputDialog message={raw} onClose={() => setRaw(null)} />
      <SaveCaseDialog messageId={caseFrom} onClose={() => setCaseFrom(null)} />
      <ConfirmDialog
        open={deleteId !== null}
        title="¿Eliminar la conversación?"
        description="Se borran todos sus mensajes y ramas."
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={remove}
      />
    </div>
  );
}
