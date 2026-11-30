"use client";

import { useRef, useTransition } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadPromptFileAction } from "../actions";

type Props = {
  variantId: string;
  variantName: string;
  /** Runs before uploading (the editor flushes pending changes to disk). */
  beforeUpload?: () => Promise<void>;
  onUploaded?: () => void | Promise<void>;
  size?: "sm" | "default";
  variant?: "outline" | "default";
};

/** Picks a .md file from the computer and loads it into a prompt variant as a new version. */
export function UploadPromptButton({ variantId, variantName, beforeUpload, onUploaded, size = "sm", variant = "outline" }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

  function onFile(file: File | undefined) {
    if (!file) return;
    if (!/\.md$/i.test(file.name)) {
      toast.error("Elige un archivo .md.");
      return;
    }
    startTransition(async () => {
      await beforeUpload?.();
      const content = await file.text();
      const result = await uploadPromptFileAction({ variantId, fileName: file.name, content });
      if (input.current) input.current.value = "";
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const { number, savedPrevious, path } = result.data;
      const parts = [
        number === null ? `${file.name} es idéntico a la última versión; no se creó una nueva.` : `${variantName}: ${file.name} guardado como v${number}.`,
      ];
      if (savedPrevious !== null) parts.push(`La copia de trabajo anterior quedó como v${savedPrevious}.`);
      toast.success(parts.join(" "), { description: `Archivo de trabajo: prompts/${path}` });
      await onUploaded?.();
    });
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".md,.MD,text/markdown"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <Button size={size} variant={variant} disabled={pending} onClick={() => input.current?.click()}>
        <Upload /> {pending ? "Subiendo…" : "Subir archivo .md"}
      </Button>
    </>
  );
}
