"use client";

import { useState, useTransition } from "react";
import { Globe, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { createVariantAction, deleteVariantAction, renameVariantAction, selectVariantAction } from "../actions";

export type VariantOption = { id: string; name: string; promptFile: string | null; versions: number };

type Props = { agentId: string; activeId: string; variants: VariantOption[] };

/**
 * Chooses which system prompt (variant, e.g. a country) the agent tabs work on.
 * Prompt and Versiones show the active variant; Playground and Comparador start with it.
 */
export function VariantSwitcher({ agentId, activeId, variants }: Props) {
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<{ mode: "create" | "rename"; name: string } | null>(null);
  const active = variants.find((v) => v.id === activeId);

  function select(variantId: string) {
    if (variantId === activeId) return;
    startTransition(async () => {
      const result = await selectVariantAction({ agentId, variantId });
      if (!result.ok) toast.error(result.error);
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!dialog) return;
    startTransition(async () => {
      const result =
        dialog.mode === "create"
          ? await createVariantAction({ agentId, name: dialog.name })
          : await renameVariantAction({ variantId: activeId, name: dialog.name });
      if (!result.ok) return void toast.error(result.error);
      toast.success(dialog.mode === "create" ? `Creado «${dialog.name.trim()}».` : "Nombre actualizado.");
      setDialog(null);
    });
  }

  function remove() {
    if (!active) return;
    startTransition(async () => {
      const result = await deleteVariantAction(active.id);
      if (result.ok) toast.success(`Eliminado «${active.name}».`);
      else toast.error(result.error);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="flex items-center gap-1 pr-1 text-xs text-muted-foreground">
        <Globe className="size-3.5" /> System prompt:
      </span>
      {variants.map((v) => (
        <button
          key={v.id}
          type="button"
          disabled={pending}
          onClick={() => select(v.id)}
          title={v.promptFile ? `prompts/${v.promptFile} · ${v.versions} versiones` : "Sin archivo todavía"}
          className={cn(
            "rounded-full border px-3 py-1 text-sm transition-colors disabled:opacity-60",
            v.id === activeId
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {v.name}
          {!v.promptFile && <span className="ml-1 text-xs opacity-70">(vacío)</span>}
        </button>
      ))}
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => setDialog({ mode: "create", name: "" })}>
        <Plus /> País / variante
      </Button>
      {active && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label={`Opciones de ${active.name}`}>
                <MoreHorizontal />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setDialog({ mode: "rename", name: active.name })}>
              <Pencil /> Renombrar «{active.name}»
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              disabled={active.versions > 0 || variants.length === 1}
              onClick={remove}
            >
              <Trash2 /> Eliminar {active.versions > 0 ? "(tiene versiones)" : ""}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{dialog?.mode === "create" ? "Nuevo país o variante" : "Renombrar variante"}</DialogTitle>
              {dialog?.mode === "create" && (
                <DialogDescription>
                  Cada variante tiene su propio archivo de prompt, su historial de versiones y su versión en producción.
                  Después podrás subir su archivo .md en la pestaña Prompt.
                </DialogDescription>
              )}
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="variant-name">Nombre</Label>
              <Input
                id="variant-name"
                placeholder="Colombia"
                value={dialog?.name ?? ""}
                onChange={(e) => setDialog((d) => d && { ...d, name: e.target.value })}
                autoFocus
                required
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={pending || !dialog?.name.trim()}>
                {dialog?.mode === "create" ? "Crear" : "Guardar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
