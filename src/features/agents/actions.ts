"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { agentRuleSchema } from "@/lib/evals/deterministic";
import { outputFormatSchema } from "@/lib/output/parse";
import { safeAction } from "@/server/action";
import { createAgent, createWorkspace } from "@/server/agents";
import { db } from "@/server/db";

const name = z.string().trim().min(1, "El nombre es obligatorio.").max(120, "Máximo 120 caracteres.");
const description = z.string().trim().max(2000).default("");

export async function createWorkspaceAction(input: { name: string; description?: string }) {
  return safeAction(async () => {
    const data = z.object({ name, description }).parse(input);
    const workspace = await createWorkspace(data);
    refresh();
    return { id: workspace.id };
  });
}

export async function createAgentAction(input: { workspaceId: string; name: string; description?: string }) {
  return safeAction(async () => {
    const data = z.object({ workspaceId: z.string().min(1), name, description }).parse(input);
    const agent = await createAgent(data);
    refresh();
    return { id: agent.id };
  });
}

export async function updateWorkspaceAction(input: { workspaceId: string; name: string; description?: string }) {
  return safeAction(async () => {
    const data = z.object({ workspaceId: z.string().min(1), name, description }).parse(input);
    await db.workspace.update({
      where: { id: data.workspaceId },
      data: { name: data.name, description: data.description },
    });
    refresh();
    return null;
  });
}

export async function deleteWorkspaceAction(workspaceId: string) {
  return safeAction(async () => {
    await db.workspace.delete({ where: { id: z.string().min(1).parse(workspaceId) } });
    refresh();
    return null;
  });
}

const agentSettingsSchema = z.object({
  agentId: z.string().min(1),
  name,
  description,
  timeZone: z.string().min(1).refine((tz) => {
    try {
      new Intl.DateTimeFormat("es-CO", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Zona horaria no válida."),
  outputFormat: outputFormatSchema,
  rules: z.array(agentRuleSchema).superRefine((rules, ctx) => {
    rules.forEach((rule, index) => {
      try {
        new RegExp(rule.pattern, "iu");
      } catch {
        ctx.addIssue({ code: "custom", message: `La regla "${rule.description}" tiene un patrón no válido.`, path: [index] });
      }
    });
    const ids = rules.map((r) => r.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "Hay reglas con el mismo identificador." });
  }),
});

export async function updateAgentSettingsAction(input: z.input<typeof agentSettingsSchema>) {
  return safeAction(async () => {
    const data = agentSettingsSchema.parse(input);
    await db.agent.update({
      where: { id: data.agentId },
      data: {
        name: data.name,
        description: data.description,
        timeZone: data.timeZone,
        outputFormat: data.outputFormat,
        rules: data.rules,
      },
    });
    refresh();
    return null;
  });
}

export async function deleteAgentAction(agentId: string) {
  return safeAction(async () => {
    await db.agent.delete({ where: { id: z.string().min(1).parse(agentId) } });
    refresh();
    return null;
  });
}
