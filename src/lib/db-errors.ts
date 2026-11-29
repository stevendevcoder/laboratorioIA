/**
 * Turns Prisma / driver-adapter errors into short Spanish messages.
 *
 * PostgreSQL on this machine returns localized (and mis-encoded) messages,
 * so classification relies only on structured codes, never on message text.
 */

type AdapterCause = { kind?: string; originalCode?: string };

type DbErrorInfo = {
  code?: string;
  kind?: string;
  sqlState?: string;
};

function readInfo(error: unknown): DbErrorInfo {
  if (typeof error !== "object" || error === null) return {};
  const e = error as { code?: unknown; meta?: { driverAdapterError?: { cause?: AdapterCause } } };
  const cause = e.meta?.driverAdapterError?.cause;
  return {
    code: typeof e.code === "string" ? e.code : undefined,
    kind: cause?.kind,
    sqlState: cause?.originalCode,
  };
}

export function describeDatabaseError(error: unknown): string {
  const { code, kind, sqlState } = readInfo(error);

  if (code === "P2021" || kind === "TableDoesNotExist" || sqlState === "42P01") {
    return "Conectada, pero faltan las migraciones. Ejecuta: npm run db:migrate";
  }
  if (code === "P1000" || kind === "AuthenticationFailed" || sqlState === "28P01") {
    return "Usuario o contraseña incorrectos en DATABASE_URL.";
  }
  if (code === "P1003" || kind === "DatabaseDoesNotExist" || sqlState === "3D000") {
    return "La base de datos indicada en DATABASE_URL no existe.";
  }
  if (kind === "DatabaseAccessDenied") {
    return "El usuario de DATABASE_URL no tiene permiso para acceder a esta base de datos.";
  }
  if (
    code === "P1001" ||
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "ETIMEDOUT" ||
    kind === "DatabaseNotReachable"
  ) {
    return "No se pudo conectar con PostgreSQL. Revisa que el servicio esté activo y el host y puerto de DATABASE_URL.";
  }

  const reference = code ?? sqlState ?? kind;
  return reference
    ? `Error de base de datos (código ${reference}).`
    : "Error desconocido al conectar con la base de datos.";
}
