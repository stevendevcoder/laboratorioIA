import { z } from "zod";
import { extractJson } from "@/lib/output/parse";

export const rubricCriterionSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]+$/, "Usa minúsculas, números y guion bajo."),
  label: z.string().min(1),
  description: z.string().min(1),
});

export type RubricCriterion = z.output<typeof rubricCriterionSchema>;

export const DEFAULT_RUBRIC_CRITERIA: RubricCriterion[] = [
  { key: "naturalidad", label: "Naturalidad", description: "Suena como una conversación humana real por chat, sin frases robóticas." },
  { key: "coherencia", label: "Coherencia", description: "Responde a lo que dijo el cliente y es consistente con el historial." },
  { key: "empatia", label: "Empatía", description: "Reconoce la situación y emociones del cliente con respeto." },
  { key: "objeciones", label: "Manejo de objeciones", description: "Resuelve dudas y objeciones con información correcta, sin presionar." },
  { key: "comercial", label: "Capacidad comercial", description: "Avanza la conversación hacia el siguiente paso de forma honesta." },
  { key: "brevedad", label: "Brevedad", description: "Mensajes cortos y fáciles de leer en el celular." },
  { key: "instrucciones", label: "Cumplimiento de instrucciones", description: "Respeta las reglas del system prompt y del caso de prueba." },
];

export type JudgeInput = {
  criteria: RubricCriterion[];
  extraInstructions?: string;
  conversation: { role: "user" | "assistant"; content: string }[];
  response: string;
  expectedBehavior?: string;
};

export function buildJudgePrompt(input: JudgeInput): { system: string; user: string } {
  const criteriaList = input.criteria.map((c) => `- ${c.key} (${c.label}): ${c.description}`).join("\n");
  const example = Object.fromEntries(
    input.criteria.map((c) => [c.key, { score: 3, justification: "…" }]),
  );

  const system = [
    "Eres un evaluador estricto de agentes conversacionales.",
    "Califica la ÚLTIMA respuesta del agente en cada criterio con un entero de 1 (muy mal) a 5 (excelente).",
    "Justifica cada puntuación en una o dos frases en español, citando lo que dijo el agente.",
    "Responde SOLO con un objeto JSON, sin texto adicional, con esta forma:",
    JSON.stringify({ scores: example, summary: "…" }),
    input.extraInstructions?.trim() ? `Instrucciones adicionales:\n${input.extraInstructions.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const transcript = input.conversation
    .map((m) => `${m.role === "user" ? "CLIENTE" : "AGENTE"}: ${m.content}`)
    .join("\n");

  const user = [
    `Criterios:\n${criteriaList}`,
    input.expectedBehavior?.trim() ? `Comportamiento esperado en este caso:\n${input.expectedBehavior.trim()}` : "",
    transcript ? `Conversación previa:\n${transcript}` : "Conversación previa: (ninguna)",
    `Respuesta del agente a evaluar:\n${input.response}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, user };
}

export type JudgeScore = { score: number; justification: string };
export type JudgeResult = { scores: Record<string, JudgeScore>; summary: string; average: number };

const judgeOutputSchema = z.object({
  scores: z.record(
    z.string(),
    z.object({
      score: z.coerce.number().int().min(1).max(5),
      justification: z.string().default(""),
    }),
  ),
  summary: z.string().default(""),
});

export function parseJudgeOutput(raw: string, criteria: RubricCriterion[]): JudgeResult {
  let json: unknown;
  try {
    json = extractJson(raw);
  } catch {
    throw new Error("El evaluador no devolvió JSON.");
  }
  const parsed = judgeOutputSchema.safeParse(json);
  if (!parsed.success) throw new Error("El JSON del evaluador no tiene el formato esperado.");

  const missing = criteria.filter((c) => !parsed.data.scores[c.key]).map((c) => c.key);
  if (missing.length > 0) throw new Error(`Faltan criterios en la evaluación: ${missing.join(", ")}.`);

  const scores = Object.fromEntries(criteria.map((c) => [c.key, parsed.data.scores[c.key]]));
  const values = Object.values(scores).map((s) => s.score);
  return {
    scores,
    summary: parsed.data.summary,
    average: values.reduce((a, b) => a + b, 0) / values.length,
  };
}
