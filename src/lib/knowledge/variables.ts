import { formatMoney } from "@/lib/format";
import type { KnowledgeData, KnowledgeEntry, KnowledgeKind } from "./schema";

export type BuiltinVariable = {
  name: string;
  description: string;
  source: KnowledgeKind | "SYSTEM";
};

export const BUILTIN_VARIABLES: BuiltinVariable[] = [
  { name: "servicios", description: "Servicios con su descripción y precio.", source: "SERVICE" },
  { name: "precios", description: "Lista de precios por servicio.", source: "SERVICE" },
  { name: "metodos_pago", description: "Métodos de pago y sus datos.", source: "PAYMENT_METHOD" },
  { name: "horarios", description: "Horarios de atención.", source: "SCHEDULE" },
  { name: "preguntas_frecuentes", description: "Preguntas frecuentes con respuesta.", source: "FAQ" },
  { name: "objeciones", description: "Objeciones con su respuesta aprobada.", source: "OBJECTION" },
  { name: "info_adicional", description: "Información adicional del negocio.", source: "INFO" },
  { name: "fecha_hoy", description: "Fecha actual en la zona horaria del agente.", source: "SYSTEM" },
];

export const BUILTIN_VARIABLE_NAMES = new Set(BUILTIN_VARIABLES.map((v) => v.name));

function byKind<K extends KnowledgeKind>(entries: KnowledgeEntry[], kind: K): KnowledgeData[K][] {
  return entries
    .filter((e) => e.kind === kind && e.active)
    .sort((a, b) => a.position - b.position)
    .map((e) => e.data as KnowledgeData[K]);
}

const joinParts = (...parts: string[]) => parts.filter((p) => p.trim() !== "").join(" — ");

export function formatToday(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/**
 * Values for the built-in variables. Missing knowledge yields an empty string,
 * which the prompt builder reports as a warning instead of inventing content.
 */
export function builtinVariableValues(
  entries: KnowledgeEntry[],
  options: { now: Date; timeZone: string },
): Record<string, string> {
  const services = byKind(entries, "SERVICE");

  return {
    servicios: services
      .map((s) =>
        `- ${joinParts(s.name, s.description, s.price === null ? "" : formatMoney(s.price, s.currency), s.notes)}`,
      )
      .join("\n"),
    precios: services
      .filter((s) => s.price !== null)
      .map((s) => `- ${s.name}: ${formatMoney(s.price as number, s.currency)}`)
      .join("\n"),
    metodos_pago: byKind(entries, "PAYMENT_METHOD")
      .map((p) => `- ${joinParts(p.name, p.details, p.instructions)}`)
      .join("\n"),
    horarios: byKind(entries, "SCHEDULE")
      .map((h) => `- ${joinParts(h.label, h.hours, h.notes)}`)
      .join("\n"),
    preguntas_frecuentes: byKind(entries, "FAQ")
      .map((f) => `P: ${f.question}\nR: ${f.answer}`)
      .join("\n\n"),
    objeciones: byKind(entries, "OBJECTION")
      .map((o) => `- Objeción: ${o.objection}\n  Respuesta aprobada: ${o.response}`)
      .join("\n"),
    info_adicional: byKind(entries, "INFO")
      .map((i) => `${i.title}:\n${i.content}`)
      .join("\n\n"),
    fecha_hoy: formatToday(options.now, options.timeZone),
  };
}

/** Prices registered in the knowledge base, used by the price evaluator. */
export function knownPrices(entries: KnowledgeEntry[]): number[] {
  return byKind(entries, "SERVICE")
    .map((s) => s.price)
    .filter((p): p is number => p !== null);
}
