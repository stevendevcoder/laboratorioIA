"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { saveGeneralSettingsAction } from "../actions";

type Props = {
  copPerUsd: number | null;
  defaultModelRefId: string | null;
  defaultJudgeModelRefId: string | null;
  models: { id: string; label: string }[];
};

const NONE = "none";

export function GeneralSettings(props: Props) {
  const [rate, setRate] = useState(props.copPerUsd?.toString() ?? "");
  const [model, setModel] = useState(props.defaultModelRefId ?? NONE);
  const [judge, setJudge] = useState(props.defaultJudgeModelRefId ?? NONE);
  const [pending, startTransition] = useTransition();
  const items = { [NONE]: "Sin definir", ...Object.fromEntries(props.models.map((m) => [m.id, m.label])) };

  function save() {
    const parsed = rate.trim() === "" ? null : Number(rate.replace(/\./g, "").replace(",", "."));
    if (parsed !== null && !Number.isFinite(parsed)) return void toast.error("La tasa de cambio no es un número.");
    startTransition(async () => {
      const result = await saveGeneralSettingsAction({
        copPerUsd: parsed,
        defaultModelRefId: model === NONE ? null : model,
        defaultJudgeModelRefId: judge === NONE ? null : judge,
      });
      if (result.ok) toast.success("Ajustes guardados.");
      else toast.error(result.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>General</CardTitle>
        <CardDescription>
          La tasa USD→COP es manual: escríbela tú (por ejemplo, la TRM del día). Sin tasa, los costos se muestran solo en
          dólares.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-[12rem_1fr_1fr_auto] md:items-end">
        <div className="space-y-2">
          <Label htmlFor="cop-rate">COP por 1 USD</Label>
          <Input id="cop-rate" inputMode="decimal" placeholder="Ej.: 3900" value={rate} onChange={(e) => setRate(e.target.value)} />
        </div>
        {(
          [
            ["Modelo predeterminado (playground)", model, setModel],
            ["Modelo evaluador predeterminado", judge, setJudge],
          ] as const
        ).map(([label, value, set]) => (
          <div key={label} className="space-y-2">
            <Label>{label}</Label>
            <Select value={value} items={items} onValueChange={(v) => v && set(v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(items).map(([id, text]) => (
                  <SelectItem key={id} value={id}>
                    {text}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
        <Button onClick={save} disabled={pending}>
          {pending ? "Guardando…" : "Guardar"}
        </Button>
      </CardContent>
    </Card>
  );
}
