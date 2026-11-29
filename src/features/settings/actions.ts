"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { safeAction } from "@/server/action";
import { encryptSecret, secretHint } from "@/server/crypto";
import { db } from "@/server/db";
import { getAdapter } from "@/server/providers";
import { importRemoteModels, providerContext } from "@/server/providers-admin";
import { updateSettings } from "@/server/settings";

const kind = z.enum(["ANTHROPIC", "OPENAI", "OPENROUTER", "OLLAMA"]);
const optionalUrl = z
  .string()
  .trim()
  .refine((v) => v === "" || /^https?:\/\/[^\s]+$/.test(v), "La URL debe empezar con http:// o https://");

export async function setApiKeyAction(input: { kind: string; apiKey: string }) {
  return safeAction(async () => {
    const data = z.object({ kind, apiKey: z.string().trim().min(8, "La API key parece incompleta.").max(500) }).parse(input);
    await db.provider.update({
      where: { kind: data.kind },
      data: { apiKeyEncrypted: encryptSecret(data.apiKey), apiKeyHint: secretHint(data.apiKey) },
    });
    refresh();
    return null;
  });
}

export async function clearApiKeyAction(providerKind: string) {
  return safeAction(async () => {
    await db.provider.update({ where: { kind: kind.parse(providerKind) }, data: { apiKeyEncrypted: null, apiKeyHint: null } });
    refresh();
    return null;
  });
}

export async function saveProviderAction(input: {
  kind: string;
  baseUrl: string;
  enabled: boolean;
  monthlyBudgetUsd: number | null;
  budgetMode: "WARN" | "BLOCK";
}) {
  return safeAction(async () => {
    const data = z
      .object({
        kind,
        baseUrl: optionalUrl,
        enabled: z.boolean(),
        monthlyBudgetUsd: z.number().nonnegative().nullable(),
        budgetMode: z.enum(["WARN", "BLOCK"]),
      })
      .parse(input);
    await db.provider.update({
      where: { kind: data.kind },
      data: {
        baseUrl: data.baseUrl || null,
        enabled: data.enabled,
        monthlyBudgetUsd: data.monthlyBudgetUsd,
        budgetMode: data.budgetMode,
      },
    });
    refresh();
    return null;
  });
}

export async function testProviderAction(providerKind: string) {
  return safeAction(async () => {
    const { ctx } = await providerContext(kind.parse(providerKind));
    return { message: await getAdapter(kind.parse(providerKind)).testConnection(ctx) };
  });
}

export async function listRemoteModelsAction(providerKind: string) {
  return safeAction(async () => {
    const k = kind.parse(providerKind);
    const { provider, ctx } = await providerContext(k);
    const [remote, existing] = await Promise.all([
      getAdapter(k).listModels(ctx),
      db.model.findMany({ where: { providerId: provider.id }, select: { modelId: true } }),
    ]);
    const imported = new Set(existing.map((m) => m.modelId));
    return remote.map((m) => ({
      modelId: m.modelId,
      displayName: m.displayName,
      contextWindow: m.contextWindow,
      inputPerMTok: m.pricing?.inputPerMTok ?? null,
      outputPerMTok: m.pricing?.outputPerMTok ?? null,
      imported: imported.has(m.modelId),
    }));
  });
}

export async function importModelsAction(input: { kind: string; modelIds: string[] }) {
  return safeAction(async () => {
    const data = z.object({ kind, modelIds: z.array(z.string().min(1)).min(1, "Elige al menos un modelo.").max(200) }).parse(input);
    const count = await importRemoteModels(data.kind, data.modelIds);
    refresh();
    return { count };
  });
}

const modelFields = z.object({
  displayName: z.string().trim().min(1, "El nombre es obligatorio.").max(120),
  contextWindow: z.number().int().positive().nullable(),
  maxOutputTokens: z.number().int().positive().nullable(),
  supportsTemperature: z.boolean(),
  active: z.boolean(),
  notes: z.string().max(1000).default(""),
});

export async function createModelAction(input: { kind: string; modelId: string } & z.input<typeof modelFields>) {
  return safeAction(async () => {
    const data = modelFields.extend({ kind, modelId: z.string().trim().min(1, "Escribe el identificador del modelo.") }).parse(input);
    const provider = await db.provider.findUniqueOrThrow({ where: { kind: data.kind } });
    const { kind: _kind, ...fields } = data;
    void _kind;
    await db.model.create({ data: { ...fields, providerId: provider.id } });
    refresh();
    return null;
  });
}

export async function updateModelAction(input: { modelRefId: string } & z.input<typeof modelFields>) {
  return safeAction(async () => {
    const { modelRefId, ...fields } = modelFields.extend({ modelRefId: z.string().min(1) }).parse(input);
    await db.model.update({ where: { id: modelRefId }, data: fields });
    refresh();
    return null;
  });
}

export async function deleteModelAction(modelRefId: string) {
  return safeAction(async () => {
    await db.model.delete({ where: { id: z.string().min(1).parse(modelRefId) } });
    refresh();
    return null;
  });
}

const tier = z.object({
  minPromptTokens: z.number().int().nonnegative(),
  inputPerMTok: z.number().nonnegative(),
  outputPerMTok: z.number().nonnegative(),
  cacheReadPerMTok: z.number().nonnegative().nullable(),
  cacheWritePerMTok: z.number().nonnegative().nullable(),
});

export async function savePricingAction(input: {
  modelRefId: string;
  tiers: z.input<typeof tier>[];
  sourceUrl: string;
  verifiedAt: string;
  notes?: string;
}) {
  return safeAction(async () => {
    const data = z
      .object({
        modelRefId: z.string().min(1),
        tiers: z
          .array(tier)
          .min(1, "Agrega al menos un tramo de precio.")
          .refine((t) => t.some((x) => x.minPromptTokens === 0), "Debe existir el tramo base (desde 0 tokens).")
          .refine((t) => new Set(t.map((x) => x.minPromptTokens)).size === t.length, "Hay tramos con el mismo umbral."),
        sourceUrl: z
          .string()
          .trim()
          .min(1, "Indica la fuente oficial del precio.")
          .refine((v) => v === "local" || /^https?:\/\//.test(v), "La fuente debe ser una URL."),
        verifiedAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Fecha de verificación no válida."),
        notes: z.string().max(1000).default(""),
      })
      .parse(input);
    await db.$transaction([
      db.pricingEntry.deleteMany({ where: { modelRefId: data.modelRefId } }),
      db.pricingEntry.createMany({
        data: data.tiers.map((t) => ({
          ...t,
          modelRefId: data.modelRefId,
          sourceUrl: data.sourceUrl,
          verifiedAt: new Date(data.verifiedAt),
          notes: data.notes,
        })),
      }),
    ]);
    refresh();
    return null;
  });
}

export async function saveGeneralSettingsAction(input: {
  copPerUsd: number | null;
  defaultModelRefId: string | null;
  defaultJudgeModelRefId: string | null;
}) {
  return safeAction(async () => {
    const data = z
      .object({
        copPerUsd: z.number().positive("La tasa debe ser mayor que cero.").nullable(),
        defaultModelRefId: z.string().nullable(),
        defaultJudgeModelRefId: z.string().nullable(),
      })
      .parse(input);
    await updateSettings(data);
    refresh();
    return null;
  });
}
