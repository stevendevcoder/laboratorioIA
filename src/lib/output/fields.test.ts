import { describe, expect, it } from "vitest";
import { flattenFields } from "./fields";

describe("flattenFields", () => {
  it("flattens nested objects with dot paths and skips the bubble list", () => {
    const rows = flattenFields(
      { respuestas: [{ tipo: "mensaje" }], nueva_etiqueta: "nuevos", attrs: { apagar_bot: false, medio_pago: null }, tags: [] },
      ["respuestas"],
    );
    expect(rows).toEqual([
      { path: "nueva_etiqueta", value: "nuevos", empty: false },
      { path: "attrs.apagar_bot", value: "false", empty: false },
      { path: "attrs.medio_pago", value: "null", empty: true },
      { path: "tags", value: "[]", empty: true },
    ]);
  });

  it("returns nothing for non-objects", () => {
    expect(flattenFields("hola")).toEqual([]);
  });
});
