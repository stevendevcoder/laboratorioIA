import "server-only";
import { slugify } from "@/lib/prompts/sections";
import { db } from "./db";

/**
 * Prompt variants: independent prompt lines inside an agent (one per country, for example).
 * Each has its own working file in prompts/, version history and production version.
 */

export async function listVariants(agentId: string) {
  return db.promptVariant.findMany({
    where: { agentId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { versions: true } } },
  });
}

/** Variant the editor works on. Creates a "Principal" variant if the agent has none. */
export async function getActiveVariant(agentId: string) {
  const agent = await db.agent.findUniqueOrThrow({ where: { id: agentId }, select: { activeVariantId: true } });
  if (agent.activeVariantId) {
    const active = await db.promptVariant.findFirst({ where: { id: agent.activeVariantId, agentId } });
    if (active) return active;
  }
  const first =
    (await db.promptVariant.findFirst({ where: { agentId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] })) ??
    (await db.promptVariant.create({ data: { agentId, name: "Principal", slug: "principal" } }));
  await db.agent.update({ where: { id: agentId }, data: { activeVariantId: first.id } });
  return first;
}

export async function getVariant(variantId: string) {
  return db.promptVariant.findUniqueOrThrow({ where: { id: variantId } });
}

async function uniqueVariantSlug(agentId: string, name: string, exceptId?: string) {
  const root = slugify(name) || "variante";
  let slug = root;
  for (let n = 2; ; n += 1) {
    const taken = await db.promptVariant.findFirst({ where: { agentId, slug, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (!taken) return slug;
    slug = `${root}-${n}`;
  }
}

export async function createVariant(agentId: string, name: string) {
  const last = await db.promptVariant.findFirst({ where: { agentId }, orderBy: { position: "desc" }, select: { position: true } });
  const variant = await db.promptVariant.create({
    data: { agentId, name, slug: await uniqueVariantSlug(agentId, name), position: (last?.position ?? -1) + 1 },
  });
  await db.agent.update({ where: { id: agentId }, data: { activeVariantId: variant.id } });
  return variant;
}

export async function renameVariant(variantId: string, name: string) {
  const variant = await getVariant(variantId);
  return db.promptVariant.update({
    where: { id: variantId },
    data: { name, slug: await uniqueVariantSlug(variant.agentId, name, variantId) },
  });
}

/** Only variants without saved versions can be deleted (versions are immutable history). */
export async function deleteVariant(variantId: string) {
  const variant = await db.promptVariant.findUniqueOrThrow({
    where: { id: variantId },
    include: { _count: { select: { versions: true } } },
  });
  if (variant._count.versions > 0) {
    throw new Error(`«${variant.name}» tiene versiones guardadas; no se puede eliminar.`);
  }
  if ((await db.promptVariant.count({ where: { agentId: variant.agentId } })) === 1) {
    throw new Error("El agente necesita al menos una variante.");
  }
  await db.promptVariant.delete({ where: { id: variantId } });
  const agent = await db.agent.findUniqueOrThrow({ where: { id: variant.agentId }, select: { activeVariantId: true } });
  if (agent.activeVariantId === variantId) await db.agent.update({ where: { id: variant.agentId }, data: { activeVariantId: null } });
}

export async function setActiveVariant(agentId: string, variantId: string) {
  await db.promptVariant.findFirstOrThrow({ where: { id: variantId, agentId } });
  await db.agent.update({ where: { id: agentId }, data: { activeVariantId: variantId } });
}
