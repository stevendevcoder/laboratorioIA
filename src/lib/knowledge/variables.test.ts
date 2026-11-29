import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/prompts/build";
import type { KnowledgeEntry } from "./schema";
import { builtinVariableValues, formatToday, knownPrices } from "./variables";

const entries: KnowledgeEntry[] = [
  {
    id: "s2",
    kind: "SERVICE",
    active: true,
    position: 2,
    data: { name: "Limpieza", description: "", price: 80000, currency: "COP", notes: "" },
  },
  {
    id: "s1",
    kind: "SERVICE",
    active: true,
    position: 1,
    data: { name: "Lectura", description: "Tarot por chat", price: 50000, currency: "COP", notes: "" },
  },
  {
    id: "s3",
    kind: "SERVICE",
    active: true,
    position: 3,
    data: { name: "A consultar", description: "", price: null, currency: "COP", notes: "" },
  },
  {
    id: "s4",
    kind: "SERVICE",
    active: false,
    position: 4,
    data: { name: "Inactivo", description: "", price: 1, currency: "COP", notes: "" },
  },
  {
    id: "p1",
    kind: "PAYMENT_METHOD",
    active: true,
    position: 1,
    data: { name: "Nequi", details: "Cuenta 300", instructions: "" },
  },
  { id: "f1", kind: "FAQ", active: true, position: 1, data: { question: "¿Es en línea?", answer: "Sí." } },
];

const now = new Date("2026-11-18T15:00:00Z");

describe("builtinVariableValues", () => {
  const values = builtinVariableValues(entries, { now, timeZone: "America/Bogota" });

  it("lists active services in order, with prices when known", () => {
    expect(values.servicios).toBe(
      "- Lectura — Tarot por chat — $ 50.000\n- Limpieza — $ 80.000\n- A consultar",
    );
    expect(values.precios).toBe("- Lectura: $ 50.000\n- Limpieza: $ 80.000");
  });

  it("formats payment methods and FAQs", () => {
    expect(values.metodos_pago).toBe("- Nequi — Cuenta 300");
    expect(values.preguntas_frecuentes).toBe("P: ¿Es en línea?\nR: Sí.");
  });

  it("leaves variables without knowledge empty instead of inventing content", () => {
    expect(values.horarios).toBe("");
    expect(values.objeciones).toBe("");
  });

  it("formats today's date in the agent's time zone", () => {
    expect(values.fecha_hoy).toBe("miércoles, 18 de noviembre de 2026");
    expect(formatToday(new Date("2026-11-19T03:00:00Z"), "America/Bogota")).toContain("18 de noviembre");
  });

  it("exposes registered prices for the price evaluator", () => {
    expect(knownPrices(entries).sort()).toEqual([50000, 80000]);
  });
});

describe("buildSystemPrompt", () => {
  const template = "Hola\n## Precios\n{{precios}}\n## Pagos\n{{metodos_pago}}\n## Horario\n{{horarios}} {{x}}\n";

  it("injects knowledge and reports missing and empty variables", () => {
    const values = builtinVariableValues(entries, { now, timeZone: "America/Bogota" });
    const built = buildSystemPrompt({ template, variables: values });
    expect(built.content).toContain("- Lectura: $ 50.000");
    expect(built.content).toContain("- Nequi — Cuenta 300");
    expect(built.missing).toEqual(["x"]);
    expect(built.empty).toEqual(["horarios"]);
  });

  it("drops disabled sections and strips the BOM", () => {
    const built = buildSystemPrompt({
      template: "﻿" + template,
      variables: {},
      disabledSectionKeys: ["pagos", "horario"],
    });
    expect(built.content).toBe("Hola\n## Precios\n{{precios}}\n");
    expect(built.disabledSectionKeys).toEqual(["horario", "pagos"]);
  });
});
