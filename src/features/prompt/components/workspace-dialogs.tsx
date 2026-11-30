"use client";

import { useState, useTransition, type ReactElement } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveVersionAction } from "../actions";

export function TitleDialog({
  open,
  title,
  initial,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  title: string;
  initial: string;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent>
        {open && <TitleForm title={title} initial={initial} onSubmit={onSubmit} />}
      </DialogContent>
    </Dialog>
  );
}

function TitleForm({ title, initial, onSubmit }: { title: string; initial: string; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="section-title">Título</Label>
        <Input id="section-title" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={!value.trim()}>
          Aceptar
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function SaveVersionDialog({
  variantId,
  getContent,
  getHash,
  onSaved,
  children,
}: {
  variantId: string;
  getContent: () => string;
  getHash: () => string;
  onSaved: (hash: string, number: number, sentContent: string) => void;
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const content = getContent();
    startTransition(async () => {
      const result = await saveVersionAction({ variantId, content, expectedHash: getHash(), changeNote: note });
      if (!result.ok) return void toast.error(result.error);
      onSaved(result.data.hash, result.data.number, content);
      setNote("");
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={children} />
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Guardar versión</DialogTitle>
            <DialogDescription>
              Crea una copia inmutable del prompt actual. Podrás compararla, restaurarla y marcarla como candidata o producción.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="change-note">¿Qué cambió?</Label>
            <Textarea
              id="change-note"
              rows={3}
              placeholder="Ej.: Acorté los saludos y reforcé la regla de no garantizar resultados."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending || !note.trim()}>
              {pending ? "Guardando…" : "Guardar versión"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
