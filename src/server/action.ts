import "server-only";
import { ZodError } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { describeDatabaseError } from "@/lib/db-errors";

function messageFor(error: unknown): string {
  if (error instanceof ZodError) return error.issues[0]?.message ?? "Datos no válidos.";
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (code === "P2002") return "Ya existe un registro con ese nombre.";
    if (code === "P2025") return "El registro ya no existe.";
    if (typeof code === "string" && /^P\d{4}$/.test(code)) return describeDatabaseError(error);
  }
  if (error instanceof Error) return error.message;
  return "Ocurrió un error inesperado.";
}

/** Runs a Server Function body and converts thrown errors into a Spanish message. */
export async function safeAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    // Next.js control-flow errors (redirect, notFound) must keep propagating.
    if (error instanceof Error && "digest" in error && String((error as { digest?: unknown }).digest).startsWith("NEXT_")) {
      throw error;
    }
    console.error(error);
    return { ok: false, error: messageFor(error) };
  }
}
