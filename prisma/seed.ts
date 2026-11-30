/**
 * Initial data. Idempotent: safe to run more than once (npm run db:seed).
 *
 * Prices were verified on 2026-11-18 at the official pages listed in `sourceUrl`.
 * They are editable in Ajustes and must be re-verified before relying on them.
 */
import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type ProviderKind } from "../src/generated/prisma/client";
import { DEFAULT_RUBRIC_CRITERIA } from "../src/lib/evals/judge";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const VERIFIED_AT = new Date("2026-11-18T00:00:00Z");
const ANTHROPIC_PRICING = "https://platform.claude.com/docs/en/about-claude/pricing";
const OPENAI_PRICING = "https://developers.openai.com/api/docs/pricing";
const VERIFIED_2026_11_19 = new Date("2026-11-19T00:00:00Z");

type Tier = { min: number; input: number; output: number; cacheRead: number | null; cacheWrite: number | null };
type SeedModel = {
  modelId: string;
  displayName: string;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  supportsTemperature: boolean;
  notes: string;
  source: string;
  /** Defaults to VERIFIED_AT. */
  verifiedAt?: Date;
  tiers: Tier[];
};

const PROVIDERS: { kind: ProviderKind; name: string; baseUrl: string | null }[] = [
  { kind: "ANTHROPIC", name: "Anthropic", baseUrl: null },
  { kind: "OPENAI", name: "OpenAI", baseUrl: null },
  { kind: "OPENROUTER", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1" },
  { kind: "OLLAMA", name: "Ollama (local)", baseUrl: "http://127.0.0.1:11434" },
];

// Cache write = 5-minute TTL rate (the lab uses the default ephemeral cache).
const MODELS: Partial<Record<ProviderKind, SeedModel[]>> = {
  ANTHROPIC: [
    {
      modelId: "claude-opus-5-5",
      displayName: "Claude Opus 5.5",
      contextWindow: 1_000_000,
      maxOutputTokens: 128_000,
      supportsTemperature: false,
      notes: "Thinking siempre activo; no acepta temperature.",
      source: ANTHROPIC_PRICING,
      tiers: [{ min: 0, input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }],
    },
    {
      modelId: "claude-sonnet-5-5",
      displayName: "Claude Sonnet 5.5",
      contextWindow: 1_000_000,
      maxOutputTokens: 128_000,
      supportsTemperature: false,
      notes: "No acepta valores de temperature distintos al predeterminado.",
      source: ANTHROPIC_PRICING,
      tiers: [{ min: 0, input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }],
    },
    {
      modelId: "claude-haiku-5-5",
      displayName: "Claude Haiku 5.5",
      contextWindow: 1_000_000,
      maxOutputTokens: 128_000,
      supportsTemperature: false,
      notes: "Precio por tramos: prompts de más de 100.000 tokens pagan la tarifa alta. Soporte de temperature no verificado.",
      source: ANTHROPIC_PRICING,
      tiers: [
        { min: 0, input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
        { min: 100_000, input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 },
      ],
    },
    {
      modelId: "claude-fable-5-2",
      displayName: "Claude Fable 5.2",
      contextWindow: 1_000_000,
      maxOutputTokens: 128_000,
      supportsTemperature: false,
      notes: "Thinking siempre activo; no acepta temperature.",
      source: ANTHROPIC_PRICING,
      tiers: [{ min: 0, input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 }],
    },
    {
      modelId: "claude-haiku-4-5",
      displayName: "Claude Haiku 4.5",
      contextWindow: 200_000,
      maxOutputTokens: 64_000,
      supportsTemperature: true,
      notes: "",
      source: ANTHROPIC_PRICING,
      tiers: [{ min: 0, input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 }],
    },
  ],
  OPENAI: [
    {
      modelId: "gpt-6.2-sol",
      displayName: "GPT-6.2 Sol",
      contextWindow: null,
      maxOutputTokens: null,
      supportsTemperature: false,
      notes: "Tramo largo para más de 272K tokens de entrada. Soporte de temperature no verificado.",
      source: OPENAI_PRICING,
      tiers: [
        { min: 0, input: 2, output: 10, cacheRead: 0.1, cacheWrite: null },
        { min: 272_000, input: 4, output: 15, cacheRead: 0.2, cacheWrite: null },
      ],
    },
    {
      modelId: "gpt-6.1-terra",
      displayName: "GPT-6.1 Terra",
      contextWindow: null,
      maxOutputTokens: null,
      supportsTemperature: false,
      notes: "Tramo largo para más de 272K tokens de entrada. Soporte de temperature no verificado.",
      source: OPENAI_PRICING,
      tiers: [
        { min: 0, input: 1, output: 5, cacheRead: 0.05, cacheWrite: null },
        { min: 272_000, input: 2, output: 7.5, cacheRead: 0.1, cacheWrite: null },
      ],
    },
    {
      modelId: "gpt-6-luna",
      displayName: "GPT-6 Luna",
      contextWindow: null,
      maxOutputTokens: null,
      supportsTemperature: false,
      notes: "Tramo largo para más de 272K tokens de entrada. Soporte de temperature no verificado.",
      source: OPENAI_PRICING,
      tiers: [
        { min: 0, input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: null },
        { min: 272_000, input: 0.2, output: 0.75, cacheRead: 0.02, cacheWrite: null },
      ],
    },
    {
      modelId: "gpt-5.6-luna",
      displayName: "GPT-5.6 Luna",
      contextWindow: null,
      maxOutputTokens: null,
      supportsTemperature: false,
      notes: "Tramo largo para más de 272K tokens de entrada. Soporte de temperature no verificado.",
      source: OPENAI_PRICING,
      verifiedAt: VERIFIED_2026_11_19,
      tiers: [
        { min: 0, input: 0.2, output: 1.2, cacheRead: 0.02, cacheWrite: null },
        { min: 272_000, input: 0.4, output: 1.8, cacheRead: 0.04, cacheWrite: null },
      ],
    },
    {
      modelId: "gpt-5-mini",
      displayName: "GPT-5 mini",
      contextWindow: null,
      maxOutputTokens: null,
      supportsTemperature: false,
      notes: "Modelo de referencia (generación anterior). La página de precios no publica tramo largo para él. Soporte de temperature no verificado.",
      source: OPENAI_PRICING,
      verifiedAt: VERIFIED_2026_11_19,
      tiers: [{ min: 0, input: 0.25, output: 2, cacheRead: 0.025, cacheWrite: null }],
    },
  ],
};

// Deterministic rules taken from the agent requirements; evaluated on every response.
const MARTHA_RULES = [
  {
    id: "no-garantias",
    description: "No garantiza resultados",
    pattern: "garantiz|100\\s?%\\s?(seguro|efectiv|garantiz)|no falla",
    kind: "forbidden",
  },
  {
    id: "no-plazos",
    description: "No promete plazos de efectividad",
    pattern: "(en|dentro de|antes de)\\s+\\d+\\s+(d[ií]as|semanas|horas)[^.\\n]{0,60}(resultado|regres|vuelv|efecto|funcion)",
    kind: "forbidden",
  },
  {
    id: "no-niega-ia",
    description: "No niega ser una IA",
    pattern: "no soy (una |un )?(ia|inteligencia artificial|bot|robot|m[aá]quina)|soy (una persona|humana|de carne)",
    kind: "forbidden",
  },
  {
    id: "no-mexico",
    description: "No se ubica en México",
    pattern: "(estoy|vivo|me encuentro|atiendo|trabajo)\\s+(en|desde)\\s+m[eé]xico",
    kind: "forbidden",
  },
  {
    id: "nombre-con-h",
    description: "Escribe Martha con H",
    pattern: "\\bMarta\\b",
    kind: "forbidden",
  },
];

async function main() {
  for (const p of PROVIDERS) {
    const provider = await db.provider.upsert({
      where: { kind: p.kind },
      create: { kind: p.kind, name: p.name, baseUrl: p.baseUrl },
      update: {},
    });
    for (const m of MODELS[p.kind] ?? []) {
      const model = await db.model.upsert({
        where: { providerId_modelId: { providerId: provider.id, modelId: m.modelId } },
        create: {
          providerId: provider.id,
          modelId: m.modelId,
          displayName: m.displayName,
          contextWindow: m.contextWindow,
          maxOutputTokens: m.maxOutputTokens,
          supportsTemperature: m.supportsTemperature,
          notes: m.notes,
        },
        update: {},
      });
      for (const t of m.tiers) {
        await db.pricingEntry.upsert({
          where: { modelRefId_minPromptTokens: { modelRefId: model.id, minPromptTokens: t.min } },
          create: {
            modelRefId: model.id,
            minPromptTokens: t.min,
            inputPerMTok: t.input,
            outputPerMTok: t.output,
            cacheReadPerMTok: t.cacheRead,
            cacheWritePerMTok: t.cacheWrite,
            sourceUrl: m.source,
            verifiedAt: m.verifiedAt ?? VERIFIED_AT,
          },
          update: {},
        });
      }
    }
  }

  const existingRubric = await db.rubric.findFirst({ where: { isDefault: true } });
  if (!existingRubric) {
    await db.rubric.create({
      data: {
        name: "Rúbrica general",
        description: "Criterios base para agentes comerciales por chat.",
        criteria: DEFAULT_RUBRIC_CRITERIA,
        isDefault: true,
      },
    });
  }

  const workspace = await db.workspace.upsert({
    where: { slug: "martha-molina" },
    create: { name: "Martha Molina", slug: "martha-molina", description: "Primer cliente del laboratorio." },
    update: {},
  });

  const promptFile = "martha-v1.md";
  const promptPath = path.join(process.cwd(), "prompts", promptFile);
  const hasPromptFile = existsSync(promptPath);

  const agent = await db.agent.upsert({
    where: { workspaceId_slug: { workspaceId: workspace.id, slug: "martha" } },
    create: {
      workspaceId: workspace.id,
      name: "Martha",
      slug: "martha",
      description: "Asistente con IA de Martha, para clientes en Colombia.",
      timeZone: "America/Bogota",
      rules: MARTHA_RULES,
    },
    update: {},
  });

  // Each country is a prompt variant with its own working file and versions.
  let colombia = await db.promptVariant.findFirst({ where: { agentId: agent.id } });
  if (!colombia) {
    colombia = await db.promptVariant.create({
      data: { agentId: agent.id, name: "Colombia", slug: "colombia", promptFile: hasPromptFile ? promptFile : null },
    });
    await db.promptVariant.create({ data: { agentId: agent.id, name: "Argentina", slug: "argentina", position: 1 } });
    await db.agent.update({ where: { id: agent.id }, data: { activeVariantId: colombia.id } });
  }

  if (hasPromptFile && (await db.promptVersion.count({ where: { variantId: colombia.id } })) === 0) {
    const content = readFileSync(promptPath, "utf8");
    const version = await db.promptVersion.create({
      data: {
        agentId: agent.id,
        variantId: colombia.id,
        number: 1,
        content,
        contentHash: createHash("sha256").update(content, "utf8").digest("hex"),
        changeNote: `Importado desde prompts/${promptFile}`,
      },
    });
    await db.promptVariant.update({ where: { id: colombia.id }, data: { baseVersionId: version.id } });
  }

  console.log(
    `Datos iniciales listos. Agente Martha ${hasPromptFile ? "con v1 importada" : "sin prompt (no existe prompts/martha-v1.md)"}.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
