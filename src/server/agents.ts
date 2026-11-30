import "server-only";
import { notFound } from "next/navigation";
import { slugify } from "@/lib/prompts/sections";
import { db } from "./db";

export async function listWorkspacesWithAgents() {
  return db.workspace.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      agents: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          description: true,
          variants: {
            orderBy: [{ position: "asc" }, { createdAt: "asc" }],
            select: { id: true, name: true, promptFile: true },
          },
          _count: { select: { versions: true, conversations: true } },
        },
      },
    },
  });
}

export async function listAgentsForNav() {
  return db.agent.findMany({
    orderBy: [{ workspace: { name: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, workspace: { select: { name: true } } },
  });
}

/** Loads an agent or renders the 404 page. */
export async function getAgentOr404(agentId: string) {
  const agent = await db.agent.findUnique({
    where: { id: agentId },
    include: { workspace: { select: { id: true, name: true } } },
  });
  if (!agent) notFound();
  return agent;
}

async function uniqueSlug(base: string, exists: (slug: string) => Promise<boolean>) {
  const root = slugify(base);
  let slug = root;
  for (let n = 2; await exists(slug); n += 1) slug = `${root}-${n}`;
  return slug;
}

export async function createWorkspace(input: { name: string; description: string }) {
  const slug = await uniqueSlug(input.name, async (s) => (await db.workspace.count({ where: { slug: s } })) > 0);
  return db.workspace.create({ data: { name: input.name, description: input.description, slug } });
}

export async function createAgent(input: { workspaceId: string; name: string; description: string }) {
  const slug = await uniqueSlug(
    input.name,
    async (s) => (await db.agent.count({ where: { workspaceId: input.workspaceId, slug: s } })) > 0,
  );
  return db.$transaction(async (tx) => {
    const agent = await tx.agent.create({
      data: { workspaceId: input.workspaceId, name: input.name, description: input.description, slug },
    });
    const variant = await tx.promptVariant.create({ data: { agentId: agent.id, name: "Principal", slug: "principal" } });
    return tx.agent.update({ where: { id: agent.id }, data: { activeVariantId: variant.id } });
  });
}
