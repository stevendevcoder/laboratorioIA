"use client";

import type { CSSProperties, ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  CornerDownRight,
  FileText,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import type { Outline, OutlineNode } from "@/lib/prompts/outline";

export const PREAMBLE_KEY = "__preamble";

export const SECTION_COLORS: Record<string, string> = {
  rojo: "#ef4444",
  naranja: "#f97316",
  amarillo: "#eab308",
  verde: "#22c55e",
  azul: "#3b82f6",
  morado: "#a855f7",
};

export type SectionActions = {
  onRename: (key: string) => void;
  onAddChild: (key: string) => void;
  onAddAfter: (key: string) => void;
  onDuplicate: (key: string) => void;
  onDelete: (key: string) => void;
  onMove: (key: string, toIndex: number) => void;
};

type TreeProps = {
  outline: Outline;
  hasPreamble: boolean;
  selectedKey: string;
  onSelect: (key: string) => void;
  visibleKeys: Set<string> | null;
  collapsed: Set<string>;
  onToggle: (key: string) => void;
  colors: Record<string, string | null>;
  actions: SectionActions;
  /** Matches of the exact-text search per section key (own text only). */
  matchCounts?: Record<string, number>;
};

function MatchCount({ count }: { count: number | undefined }) {
  if (!count) return null;
  return (
    <span
      className="shrink-0 rounded bg-amber-500/20 px-1 font-mono text-[10px] text-amber-800 tabular-nums"
      title={`${count} coincidencias del texto buscado`}
    >
      {count}
    </span>
  );
}

const CHANGE_STYLES = {
  added: "bg-emerald-500",
  modified: "bg-sky-500",
  removed: "bg-red-500",
  unchanged: "",
} as const;

function TokenBar({ tokens, total }: { tokens: number; total: number }) {
  const share = total > 0 ? tokens / total : 0;
  return (
    <span className="flex shrink-0 items-center gap-1.5" title={`≈${formatNumber(tokens)} tokens (${(share * 100).toFixed(1)} % del total)`}>
      <span className="h-1.5 w-10 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary/60" style={{ width: `${Math.max(2, share * 100)}%` }} />
      </span>
      <span className="w-10 text-right font-mono text-[10px] text-muted-foreground tabular-nums">
        {tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : tokens}
      </span>
    </span>
  );
}

function SortableRow({
  node,
  depth,
  props,
  siblings,
  children,
}: {
  node: OutlineNode;
  depth: number;
  props: TreeProps;
  siblings: string[];
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: node.key,
  });
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  const selected = props.selectedKey === node.key;
  const hasChildren = node.childKeys.length > 0;
  const isCollapsed = props.collapsed.has(node.key) && !props.visibleKeys;
  const index = siblings.indexOf(node.key);
  const color = props.colors[node.key];

  return (
    <li ref={setNodeRef} style={style}>
      <div
        className={cn(
          "group flex items-center gap-1 rounded-md py-1 pr-1 text-sm",
          selected ? "bg-primary/10 text-foreground" : "hover:bg-muted",
        )}
        style={{ paddingLeft: depth * 12 + 2 }}
      >
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="cursor-grab text-muted-foreground/40 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          aria-label="Arrastrar para reordenar"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-3.5" />
        </button>
        <button
          type="button"
          className={cn("text-muted-foreground", !hasChildren && "invisible")}
          onClick={() => props.onToggle(node.key)}
          aria-label={isCollapsed ? "Expandir" : "Contraer"}
        >
          <ChevronRight className={cn("size-3.5 transition-transform", !isCollapsed && "rotate-90")} />
        </button>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => props.onSelect(node.key)}>
          {color && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: SECTION_COLORS[color] ?? color }} />}
          <span className={cn("truncate", node.level === 1 && "font-medium")}>{node.title}</span>
          <MatchCount count={props.matchCounts?.[node.key]} />
          {node.change && node.change !== "unchanged" && (
            <span
              className={cn("size-1.5 shrink-0 rounded-full", CHANGE_STYLES[node.change])}
              title={node.change === "added" ? "Nueva desde la versión base" : "Modificada desde la versión base"}
            />
          )}
          {node.worstSeverity && node.worstSeverity !== "info" && (
            <TriangleAlert
              className={cn("size-3 shrink-0", node.worstSeverity === "error" ? "text-destructive" : "text-amber-500")}
              aria-label={`${node.issueCount} avisos`}
            />
          )}
        </button>
        <TokenBar tokens={node.subtreeTokens} total={props.outline.totalTokens} />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button type="button" className="rounded p-0.5 text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-background data-[popup-open]:opacity-100" aria-label="Acciones de la sección" />
            }
          >
            <MoreHorizontal className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={() => props.actions.onRename(node.key)}>
              <Pencil /> Renombrar
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => props.actions.onAddChild(node.key)}>
              <CornerDownRight /> Añadir subsección
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => props.actions.onAddAfter(node.key)}>
              <Plus /> Añadir sección después
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => props.actions.onDuplicate(node.key)}>
              <Copy /> Duplicar
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={index <= 0} onClick={() => props.actions.onMove(node.key, index - 1)}>
              <ArrowUp /> Subir
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index >= siblings.length - 1} onClick={() => props.actions.onMove(node.key, index + 1)}>
              <ArrowDown /> Bajar
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => props.actions.onDelete(node.key)}>
              <Trash2 /> Eliminar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {hasChildren && !isCollapsed && children}
    </li>
  );
}

function Branch({ keys, depth, props }: { keys: string[]; depth: number; props: TreeProps }) {
  const visible = props.visibleKeys ? keys.filter((k) => props.visibleKeys!.has(k)) : keys;
  if (visible.length === 0) return null;
  return (
    <SortableContext items={keys} strategy={verticalListSortingStrategy}>
      <ul className="space-y-px">
        {visible.map((key) => {
          const node = props.outline.nodes[key];
          return (
            <SortableRow key={key} node={node} depth={depth} props={props} siblings={keys}>
              <Branch keys={node.childKeys} depth={depth + 1} props={props} />
            </SortableRow>
          );
        })}
      </ul>
    </SortableContext>
  );
}

export function SectionTree(props: TreeProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = props.outline.nodes[String(active.id)];
    const to = props.outline.nodes[String(over.id)];
    if (!from || !to || from.parentKey !== to.parentKey) return;
    const siblings = from.parentKey ? props.outline.nodes[from.parentKey].childKeys : props.outline.rootKeys;
    props.actions.onMove(from.key, siblings.indexOf(to.key));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      {props.hasPreamble && (!props.visibleKeys || props.visibleKeys.has(PREAMBLE_KEY)) && (
        <button
          type="button"
          onClick={() => props.onSelect(PREAMBLE_KEY)}
          className={cn(
            "mb-px flex w-full items-center gap-1.5 rounded-md py-1 pr-1 pl-7 text-left text-sm",
            props.selectedKey === PREAMBLE_KEY ? "bg-primary/10" : "hover:bg-muted",
          )}
        >
          <FileText className="size-3.5 text-muted-foreground" />
          <span className="flex-1 truncate italic">Inicio (antes del primer título)</span>
          <MatchCount count={props.matchCounts?.[PREAMBLE_KEY]} />
          <TokenBar tokens={props.outline.preambleTokens} total={props.outline.totalTokens} />
          <span className="w-4" />
        </button>
      )}
      <Branch keys={props.outline.rootKeys} depth={0} props={props} />
    </DndContext>
  );
}
