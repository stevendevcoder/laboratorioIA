import { z } from "zod";

export const KNOWLEDGE_KINDS = [
  "SERVICE",
  "PAYMENT_METHOD",
  "SCHEDULE",
  "FAQ",
  "OBJECTION",
  "INFO",
] as const;

export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

const text = (max = 4000) => z.string().trim().max(max);

export const knowledgeDataSchemas = {
  SERVICE: z.object({
    name: text(200).min(1, "El nombre es obligatorio."),
    description: text().default(""),
    price: z.number().nonnegative().nullable().default(null),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Usa un código de moneda de 3 letras (COP, USD…).").default("COP"),
    notes: text().default(""),
  }),
  PAYMENT_METHOD: z.object({
    name: text(200).min(1, "El nombre es obligatorio."),
    details: text().default(""),
    instructions: text().default(""),
  }),
  SCHEDULE: z.object({
    label: text(200).min(1, "Indica los días (p. ej. Lunes a viernes)."),
    hours: text(200).default(""),
    notes: text().default(""),
  }),
  FAQ: z.object({
    question: text(1000).min(1, "La pregunta es obligatoria."),
    answer: text().min(1, "La respuesta es obligatoria."),
  }),
  OBJECTION: z.object({
    objection: text(1000).min(1, "La objeción es obligatoria."),
    response: text().min(1, "La respuesta aprobada es obligatoria."),
  }),
  INFO: z.object({
    title: text(200).min(1, "El título es obligatorio."),
    content: text(20000).min(1, "El contenido es obligatorio."),
  }),
} satisfies Record<KnowledgeKind, z.ZodType>;

export type KnowledgeData = {
  [K in KnowledgeKind]: z.output<(typeof knowledgeDataSchemas)[K]>;
};

export type KnowledgeEntry = {
  [K in KnowledgeKind]: { id: string; kind: K; active: boolean; position: number; data: KnowledgeData[K] };
}[KnowledgeKind];

export const KNOWLEDGE_LABELS: Record<KnowledgeKind, { singular: string; plural: string }> = {
  SERVICE: { singular: "Servicio", plural: "Servicios y precios" },
  PAYMENT_METHOD: { singular: "Método de pago", plural: "Métodos de pago" },
  SCHEDULE: { singular: "Horario", plural: "Horarios" },
  FAQ: { singular: "Pregunta frecuente", plural: "Preguntas frecuentes" },
  OBJECTION: { singular: "Objeción", plural: "Objeciones y respuestas aprobadas" },
  INFO: { singular: "Información", plural: "Información adicional" },
};

/** Parses stored JSON into typed data; invalid rows are reported, not thrown. */
export function parseKnowledgeData<K extends KnowledgeKind>(kind: K, data: unknown) {
  return knowledgeDataSchemas[kind].safeParse(data) as z.ZodSafeParseResult<KnowledgeData[K]>;
}
