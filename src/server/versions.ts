import "server-only";
import type { PromptStatus } from "@/generated/prisma/client";
import { sha256 } from "./crypto";
import { db } from "./db";

export async function createVersion(input: {
  agentId: string;
  content: string;
  changeNote: string;
  parentId?: string | null;
}) {
  return db.$transaction(async (tx) => {
    const last = await tx.promptVersion.findFirst({
      where: { agentId: input.agentId },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    const version = await tx.promptVersion.create({
      data: {
        agentId: input.agentId,
        number: (last?.number ?? 0) + 1,
        content: input.content,
        contentHash: sha256(input.content),
        changeNote: input.changeNote.trim() || "Sin descripción",
        parentId: input.parentId ?? null,
      },
    });
    await tx.agent.update({ where: { id: input.agentId }, data: { baseVersionId: version.id } });
    return version;
  });
}

/**
 * Changes a version's status. Promoting to PRODUCTION demotes the current
 * production version to CANDIDATE in the same transaction, so an agent never
 * has two production versions.
 */
export async function setVersionStatus(versionId: string, status: PromptStatus) {
  return db.$transaction(async (tx) => {
    const version = await tx.promptVersion.findUniqueOrThrow({ where: { id: versionId } });
    if (status === "PRODUCTION") {
      await tx.promptVersion.updateMany({
        where: { agentId: version.agentId, status: "PRODUCTION", id: { not: versionId } },
        data: { status: "CANDIDATE" },
      });
    }
    return tx.promptVersion.update({ where: { id: versionId }, data: { status } });
  });
}

export async function listVersions(agentId: string) {
  return db.promptVersion.findMany({
    where: { agentId },
    orderBy: { number: "desc" },
    select: { id: true, number: true, changeNote: true, status: true, createdAt: true, contentHash: true, parentId: true },
  });
}

export async function getVersion(versionId: string) {
  return db.promptVersion.findUniqueOrThrow({ where: { id: versionId } });
}

export const STATUS_LABELS: Record<PromptStatus, string> = {
  DRAFT: "Borrador",
  CANDIDATE: "Candidata",
  PRODUCTION: "Producción",
};
