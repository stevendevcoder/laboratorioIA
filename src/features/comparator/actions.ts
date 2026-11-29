"use server";

import { after } from "next/server";
import { z } from "zod";
import { safeAction } from "@/server/action";
import {
  createReplayComparison,
  estimateReplay,
  getComparisonView,
  isRunning,
  replayTurnsFrom,
  runComparison,
  voteComparison,
  type ReplayInput,
} from "@/server/comparisons";
import { db } from "@/server/db";

const id = z.string().min(1);

/** Customer turns of a playground chat, to preview what will be replayed. */
export async function previewTurnsAction(conversationId: string) {
  return safeAction(async () => {
    const turns = await replayTurnsFrom(id.parse(conversationId));
    return turns.map((t) => t.user);
  });
}

export async function estimateReplayAction(input: ReplayInput) {
  return safeAction(() => estimateReplay(input));
}

/** Creates the comparison and runs it in the background; the page polls its progress. */
export async function startReplayAction(input: ReplayInput) {
  return safeAction(async () => {
    const comparisonId = await createReplayComparison(input);
    after(() => runComparison(comparisonId));
    return { id: comparisonId };
  });
}

/** Resumes an interrupted comparison or retries the scenarios that failed. */
export async function resumeComparisonAction(comparisonId: string) {
  return safeAction(async () => {
    const cid = id.parse(comparisonId);
    if (!isRunning(cid)) after(() => runComparison(cid));
    return null;
  });
}

export async function getComparisonAction(comparisonId: string) {
  return safeAction(() => getComparisonView(id.parse(comparisonId)));
}

export async function voteAction(input: { comparisonId: string; entryId: string; note: string }) {
  return safeAction(async () => {
    const data = z.object({ comparisonId: id, entryId: id, note: z.string().trim().max(2000).default("") }).parse(input);
    await voteComparison(data.comparisonId, data.entryId, data.note);
    return getComparisonView(data.comparisonId);
  });
}

export async function clearVoteAction(comparisonId: string) {
  return safeAction(async () => {
    const cid = id.parse(comparisonId);
    await db.vote.deleteMany({ where: { comparisonId: cid } });
    return getComparisonView(cid);
  });
}

export async function deleteComparisonAction(comparisonId: string) {
  return safeAction(async () => {
    const cid = id.parse(comparisonId);
    if (isRunning(cid)) throw new Error("Espera a que termine la comparación antes de eliminarla.");
    await db.comparison.delete({ where: { id: cid } });
    return null;
  });
}
