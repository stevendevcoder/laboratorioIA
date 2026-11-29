"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Code2,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Pencil,
  RefreshCw,
  ScrollText,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatCop, formatMs, formatNumber, formatUsd } from "@/lib/format";
import type { Bubble } from "@/lib/output/parse";
import type { PlaygroundMessage } from "../types";
import { StructuredPopover } from "./structured-popover";

const BUBBLE_ICON = { audio: FileAudio, image: FileImage, video: FileVideo, file: FileText } as const;
const BUBBLE_LABEL = { audio: "Audio", image: "Imagen", video: "Video", file: "Archivo" } as const;

export type MessageHandlers = {
  onEdit: (messageId: string, content: string) => void;
  onRegenerate: (messageId: string) => void;
  onSwitch: (messageId: string) => void;
  onInspect: (renderedPromptId: string) => void;
  onRaw: (message: PlaygroundMessage) => void;
  onSaveCase: (messageId: string) => void;
  onQuickReply: (text: string) => void;
};

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label={label} onClick={onClick} />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function BranchNav({ message, onSwitch }: { message: PlaygroundMessage; onSwitch: (id: string) => void }) {
  if (message.siblingCount < 2) return null;
  return (
    <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
      <Button variant="ghost" size="icon-xs" disabled={!message.prevSiblingId} aria-label="Rama anterior" onClick={() => message.prevSiblingId && onSwitch(message.prevSiblingId)}>
        <ChevronLeft />
      </Button>
      {message.siblingIndex + 1}/{message.siblingCount}
      <Button variant="ghost" size="icon-xs" disabled={!message.nextSiblingId} aria-label="Rama siguiente" onClick={() => message.nextSiblingId && onSwitch(message.nextSiblingId)}>
        <ChevronRight />
      </Button>
    </span>
  );
}

export function TypingBubble() {
  return (
    <div className="flex w-fit items-center gap-1 rounded-2xl rounded-bl-sm bg-muted px-3 py-2.5" aria-label="Escribiendo">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </div>
  );
}

export function BubbleView({ bubble }: { bubble: Bubble }) {
  if (bubble.kind === "text") {
    return <div className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm whitespace-pre-wrap">{bubble.content}</div>;
  }
  const Icon = BUBBLE_ICON[bubble.kind];
  return (
    <div className="flex w-fit max-w-[85%] items-center gap-2 rounded-2xl rounded-bl-sm border border-dashed bg-background px-3 py-2 text-sm">
      <Icon className="size-4 text-muted-foreground" />
      <span className="text-muted-foreground">{BUBBLE_LABEL[bubble.kind]}:</span>
      <span className="font-mono text-xs break-all">{bubble.content}</span>
    </div>
  );
}

export function Metrics({ message, copPerUsd }: { message: PlaygroundMessage; copPerUsd: number | null }) {
  const llm = message.llm;
  if (!llm) return null;
  const cached = llm.cacheReadTokens + llm.cacheWriteTokens;
  return (
    <p className="text-[11px] text-muted-foreground tabular-nums">
      <span className="font-mono">{llm.model}</span> · entrada {formatNumber(llm.inputTokens + cached)}
      {cached > 0 && ` (caché: ${formatNumber(llm.cacheReadTokens)} leídos, ${formatNumber(llm.cacheWriteTokens)} escritos)`} · salida{" "}
      {formatNumber(llm.outputTokens)} · {formatMs(llm.latencyMs)} ·{" "}
      {llm.costUsd === null ? "sin precio registrado" : `${formatUsd(llm.costUsd)}${copPerUsd ? ` · ${formatCop(llm.costUsd * copPerUsd)}` : ""}`}
    </p>
  );
}

function UserMessage({ message, handlers, disabled }: { message: PlaygroundMessage; handlers: MessageHandlers; disabled: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  return (
    <div className="group flex flex-col items-end gap-1">
      {editing ? (
        <div className="w-full max-w-[85%] space-y-2">
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} autoFocus />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={!draft.trim() || disabled}
              onClick={() => {
                setEditing(false);
                handlers.onEdit(message.id, draft);
              }}
            >
              Enviar como nueva rama
            </Button>
          </div>
        </div>
      ) : (
        <div className="w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
          {message.content}
        </div>
      )}
      <div className="flex items-center gap-1 opacity-60 group-hover:opacity-100">
        <BranchNav message={message} onSwitch={handlers.onSwitch} />
        {!editing && (
          <>
            <IconAction label="Editar y regenerar desde aquí" onClick={() => !disabled && setEditing(true)}>
              <Pencil />
            </IconAction>
            <IconAction label="Guardar hasta aquí como caso de prueba" onClick={() => handlers.onSaveCase(message.id)}>
              <ClipboardList />
            </IconAction>
          </>
        )}
      </div>
    </div>
  );
}

function AssistantMessage({
  message,
  handlers,
  copPerUsd,
  visibleBubbles,
  showQuickReplies,
  disabled,
}: {
  message: PlaygroundMessage;
  handlers: MessageHandlers;
  copPerUsd: number | null;
  visibleBubbles: number;
  showQuickReplies: boolean;
  disabled: boolean;
}) {
  const parsed = message.parsed;
  const bubbles = parsed?.bubbles ?? (message.content ? [{ kind: "text" as const, content: message.content }] : []);
  const shown = bubbles.slice(0, visibleBubbles);
  const failed = parsed?.checks?.filter((c) => !c.passed) ?? [];
  const typing = visibleBubbles < bubbles.length;

  return (
    <div className="group flex flex-col items-start gap-1.5">
      {bubbles.length === 0 && <p className="text-xs text-muted-foreground italic">El agente no envió mensajes en este turno.</p>}
      {shown.map((bubble, i) => (
        <BubbleView key={i} bubble={bubble} />
      ))}
      {typing && <TypingBubble />}
      {!typing && (
        <>
          {showQuickReplies && parsed?.quickReplies && parsed.quickReplies.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {parsed.quickReplies.map((reply) => (
                <Button key={reply} size="sm" variant="outline" className="rounded-full" disabled={disabled} onClick={() => handlers.onQuickReply(reply)}>
                  {reply}
                </Button>
              ))}
            </div>
          )}
          {(parsed?.error || parsed?.notice || parsed?.budgetWarning) && (
            <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
              <TriangleAlert className="size-3.5" /> {[parsed.error, parsed.notice, parsed.budgetWarning].filter(Boolean).join(" ")}
            </p>
          )}
          {failed.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {failed.map((check) => (
                <span key={check.id} className="rounded bg-red-500/10 px-1.5 py-0.5 text-[11px] text-red-700 dark:text-red-400">
                  Incumple: {check.label}
                </span>
              ))}
            </div>
          )}
          <Metrics message={message} copPerUsd={copPerUsd} />
          <div className="flex items-center gap-1 opacity-60 group-hover:opacity-100">
            <BranchNav message={message} onSwitch={handlers.onSwitch} />
            <StructuredPopover parsed={parsed} />
            <IconAction label="Regenerar respuesta" onClick={() => !disabled && handlers.onRegenerate(message.id)}>
              <RefreshCw />
            </IconAction>
            {message.renderedPromptId && (
              <IconAction label="Ver el system prompt enviado" onClick={() => handlers.onInspect(message.renderedPromptId!)}>
                <ScrollText />
              </IconAction>
            )}
            <IconAction label="Ver respuesta cruda" onClick={() => handlers.onRaw(message)}>
              <Code2 />
            </IconAction>
          </div>
        </>
      )}
    </div>
  );
}

export function MessageList({
  messages,
  handlers,
  copPerUsd,
  reveal,
  disabled,
}: {
  messages: PlaygroundMessage[];
  handlers: MessageHandlers;
  copPerUsd: number | null;
  reveal: { messageId: string; shown: number } | null;
  disabled: boolean;
}) {
  return (
    <div className="space-y-4">
      {messages.map((message, index) =>
        message.role === "USER" ? (
          <UserMessage key={message.id} message={message} handlers={handlers} disabled={disabled} />
        ) : (
          <AssistantMessage
            key={message.id}
            message={message}
            handlers={handlers}
            copPerUsd={copPerUsd}
            visibleBubbles={reveal?.messageId === message.id ? reveal.shown : Number.POSITIVE_INFINITY}
            showQuickReplies={index === messages.length - 1}
            disabled={disabled}
          />
        ),
      )}
    </div>
  );
}

