import Papa from "papaparse";

/**
 * Parses conversation exports into a neutral shape.
 *
 * JSON: an array (or { conversations: [...] }) of
 *   { id?, contact_name?, paid?, messages: [{ role, content, created_at? }] }
 * CSV: one row per message with columns
 *   conversation_id, role, content, [created_at], [contact_name], [paid]
 */

export type ImportedMessage = { role: "USER" | "ASSISTANT"; content: string; createdAt: Date | null };

export type ImportedConversation = {
  externalId: string;
  contactName: string;
  paid: boolean | null;
  messages: ImportedMessage[];
};

export type ImportParseResult = { conversations: ImportedConversation[]; warnings: string[] };

const USER_ROLES = new Set(["user", "customer", "cliente", "contact", "contacto", "incoming", "0"]);
const ASSISTANT_ROLES = new Set(["assistant", "agent", "agente", "bot", "outgoing", "1"]);

function mapRole(value: unknown): ImportedMessage["role"] | null {
  const role = String(value ?? "").trim().toLowerCase();
  if (USER_ROLES.has(role)) return "USER";
  if (ASSISTANT_ROLES.has(role)) return "ASSISTANT";
  return null;
}

function parsePaid(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  const text = String(value ?? "").trim().toLowerCase();
  if (["true", "si", "sí", "1", "pagada", "pagado", "paid", "yes"].includes(text)) return true;
  if (["false", "no", "0", "no pagada", "no_pagada", "unpaid"].includes(text)) return false;
  return null;
}

function parseDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = typeof value === "number" ? new Date(value < 1e12 ? value * 1000 : value) : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function sortMessages(messages: ImportedMessage[]): ImportedMessage[] {
  if (messages.some((m) => m.createdAt === null)) return messages;
  return [...messages].sort((a, b) => a.createdAt!.getTime() - b.createdAt!.getTime());
}

export function parseJsonExport(text: string): ImportParseResult {
  const warnings: string[] = [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("El archivo no es un JSON válido.");
  }
  const list = Array.isArray(data) ? data : (data as { conversations?: unknown })?.conversations;
  if (!Array.isArray(list)) throw new Error('El JSON debe ser una lista de conversaciones o tener la clave "conversations".');

  const conversations: ImportedConversation[] = [];
  list.forEach((raw, index) => {
    const item = raw as Record<string, unknown>;
    const rawMessages = Array.isArray(item.messages) ? item.messages : [];
    const messages: ImportedMessage[] = [];
    rawMessages.forEach((m, i) => {
      const msg = m as Record<string, unknown>;
      const role = mapRole(msg.role ?? msg.sender_type ?? msg.message_type);
      const content = String(msg.content ?? msg.text ?? "").trim();
      if (!role) return warnings.push(`Conversación ${index + 1}, mensaje ${i + 1}: rol desconocido, se omitió.`);
      if (!content) return;
      messages.push({ role, content, createdAt: parseDate(msg.created_at ?? msg.createdAt ?? msg.timestamp) });
    });
    if (messages.length === 0) {
      warnings.push(`Conversación ${index + 1}: sin mensajes válidos, se omitió.`);
      return;
    }
    conversations.push({
      externalId: String(item.id ?? item.conversation_id ?? index + 1),
      contactName: String(item.contact_name ?? item.contactName ?? ""),
      paid: parsePaid(item.paid),
      messages: sortMessages(messages),
    });
  });
  return { conversations, warnings };
}

export function parseCsvExport(text: string): ImportParseResult {
  const warnings: string[] = [];
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  if (parsed.errors.length > 0) {
    warnings.push(...parsed.errors.slice(0, 5).map((e) => `Fila ${(e.row ?? 0) + 2}: ${e.message}`));
  }
  const fields = parsed.meta.fields ?? [];
  for (const required of ["conversation_id", "role", "content"]) {
    if (!fields.includes(required)) throw new Error(`Falta la columna obligatoria "${required}".`);
  }

  const groups = new Map<string, ImportedConversation>();
  parsed.data.forEach((row, index) => {
    const id = row.conversation_id?.trim();
    const role = mapRole(row.role);
    const content = row.content?.trim() ?? "";
    if (!id || !content) return;
    if (!role) {
      warnings.push(`Fila ${index + 2}: rol desconocido "${row.role}", se omitió.`);
      return;
    }
    const conversation = groups.get(id) ?? { externalId: id, contactName: "", paid: null, messages: [] };
    if (row.contact_name?.trim()) conversation.contactName = row.contact_name.trim();
    const paid = parsePaid(row.paid);
    if (paid !== null) conversation.paid = paid;
    conversation.messages.push({ role, content, createdAt: parseDate(row.created_at) });
    groups.set(id, conversation);
  });

  const conversations = [...groups.values()].map((c) => ({ ...c, messages: sortMessages(c.messages) }));
  return { conversations, warnings };
}
