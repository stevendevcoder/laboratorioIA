import { describe, expect, it } from "vitest";
import { describeDatabaseError } from "./db-errors";

// Shapes captured from real Prisma 7 + @prisma/adapter-pg errors.
function adapterError(code: string, kind: string, originalCode: string) {
  return { code, meta: { driverAdapterError: { cause: { kind, originalCode } } } };
}

describe("describeDatabaseError", () => {
  it("detects a wrong password from the adapter kind", () => {
    expect(describeDatabaseError(adapterError("P2010", "AuthenticationFailed", "28P01"))).toMatch(
      /contraseña incorrectos/,
    );
  });

  it("detects a refused connection from the socket code", () => {
    expect(describeDatabaseError({ code: "ECONNREFUSED" })).toMatch(/No se pudo conectar/);
  });

  it("detects pending migrations from the Prisma code", () => {
    expect(describeDatabaseError({ code: "P2021" })).toMatch(/faltan las migraciones/);
  });

  it("detects a missing database from the SQL state", () => {
    expect(describeDatabaseError(adapterError("P2010", "postgres", "3D000"))).toMatch(/no existe/);
  });

  it("falls back to the code when the error is unknown", () => {
    expect(describeDatabaseError({ code: "P9999" })).toBe("Error de base de datos (código P9999).");
  });

  it("handles values that are not errors", () => {
    expect(describeDatabaseError("boom")).toBe("Error desconocido al conectar con la base de datos.");
    expect(describeDatabaseError(null)).toBe("Error desconocido al conectar con la base de datos.");
  });
});
