"use client";

import { useState, useTransition } from "react";
import { FilePlus2, FileText, Folder, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";
import { createPromptFileAction, linkPromptFileAction } from "../actions";
import { UploadPromptButton } from "./upload-prompt-button";

type FileRow = { path: string; size: number; modifiedAt: string; linkedTo: string | null };

type Props = {
  variantId: string;
  variantName: string;
  /** Folder inside prompts/ where this variant's (country's) files live. */
  folder: string;
  files: FileRow[];
  versions: { id: string; number: number; changeNote: string }[];
  missingFile: string | null;
};

/** Groups files by their folder in prompts/ ("" = root), the variant's folder first. */
function groupByFolder(files: FileRow[], folder: string) {
  const groups = new Map<string, FileRow[]>();
  for (const file of files) {
    const slash = file.path.lastIndexOf("/");
    const dir = slash === -1 ? "" : file.path.slice(0, slash);
    groups.set(dir, [...(groups.get(dir) ?? []), file]);
  }
  const rank = (dir: string) => (dir.toLowerCase() === folder.toLowerCase() ? 0 : dir === "" ? 2 : 1);
  return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}

export function LinkFilePanel({ variantId, variantName, folder, files, versions, missingFile }: Props) {
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [fromVersion, setFromVersion] = useState<string>("empty");

  function link(path: string) {
    startTransition(async () => {
      const result = await linkPromptFileAction({ variantId, path });
      if (result.ok) toast.success(`Vinculado prompts/${path}.`);
      else toast.error(result.error);
    });
  }

  function create() {
    startTransition(async () => {
      const result = await createPromptFileAction({ variantId, name, fromVersionId: fromVersion === "empty" ? null : fromVersion });
      if (result.ok) toast.success(`Creado prompts/${result.data.path}.`);
      else toast.error(result.error);
    });
  }

  const versionItems = {
    empty: "Archivo vacío",
    ...Object.fromEntries(versions.map((v) => [v.id, `Copia de v${v.number}: ${v.changeNote}`])),
  };

  return (
    <div className="max-w-4xl space-y-4">
      {missingFile && (
        <Alert variant="destructive">
          <AlertTitle>No se encontró prompts/{missingFile}</AlertTitle>
          <AlertDescription>El archivo se movió o se borró. Vincula otro archivo o crea uno nuevo.</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Subir el system prompt de {variantName}</CardTitle>
          <CardDescription>
            Elige un archivo .md de tu computador. Se copia a la carpeta prompts/{folder}/, queda como copia de trabajo de{" "}
            {variantName} y se guarda como versión.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UploadPromptButton variantId={variantId} variantName={variantName} size="default" variant="default" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>O vincular un archivo que ya está en la carpeta prompts/</CardTitle>
          <CardDescription>
            El archivo será la copia de trabajo: el editor lo modifica directamente y detecta cambios hechos desde otros
            programas. Si el agente aún no tiene versiones, el contenido actual se guarda como v1.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {files.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay archivos .md en la carpeta prompts/ del proyecto. Copia ahí tu archivo y recarga la página.
            </p>
          ) : (
            <div className="space-y-3">
              {groupByFolder(files, folder).map(([dir, group]) => (
                <div key={dir} className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Folder className="size-3.5" /> prompts/{dir ? `${dir}/` : ""}
                    {dir.toLowerCase() === folder.toLowerCase() && <span>· carpeta de {variantName}</span>}
                  </p>
                  <ul className="divide-y rounded-lg ring-1 ring-foreground/10">
                    {group.map((file) => (
                      <li key={file.path} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                        <FileText className="size-4 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-mono">{file.path.split("/").pop()}</span>
                          <span className="block text-xs text-muted-foreground">
                            {(file.size / 1024).toFixed(1)} KB · modificado {formatDateTime(file.modifiedAt)}
                            {file.linkedTo && ` · usado por ${file.linkedTo}`}
                          </span>
                        </span>
                        <Button size="sm" disabled={pending} onClick={() => link(file.path)}>
                          <Link2 /> Vincular
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>O crear un archivo nuevo</CardTitle>
          <CardDescription>Se crea en la carpeta prompts/{folder}/.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <div className="space-y-2">
            <Label htmlFor="new-file">Nombre del archivo</Label>
            <Input id="new-file" placeholder="mi-agente.md" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Contenido inicial</Label>
            <Select value={fromVersion} items={versionItems} onValueChange={(v) => v && setFromVersion(v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(versionItems).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button disabled={pending || !name.trim()} onClick={create}>
            <FilePlus2 /> Crear y vincular
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
