import { describe, expect, it } from "vitest";
import { buildOutline, searchOutline } from "./outline";
import { parsePrompt } from "./sections";

const text = "Intro\n# Reglas\nUsa precios.\n## Pagos\nSolo Nequi.\n## Horario\nLunes.\n# Ejemplos\nHola\n";
const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

describe("buildOutline", () => {
  const parsed = parsePrompt(text);
  const outline = buildOutline(
    parsed,
    words,
    [
      { severity: "info", code: "long-section", message: "", sectionKey: "reglas/pagos", line: 4 },
      { severity: "warning", code: "undefined-variable", message: "", sectionKey: "reglas/pagos", line: 5 },
    ],
    { "reglas/horario": "modified" },
  );

  it("sums tokens bottom-up and totals the document", () => {
    expect(outline.nodes["reglas/pagos"].ownTokens).toBe(4);
    expect(outline.nodes.reglas.subtreeTokens).toBe(4 + 4 + 3);
    expect(outline.totalTokens).toBe(1 + 11 + 3);
  });

  it("attaches issues and change status", () => {
    expect(outline.nodes["reglas/pagos"].issueCount).toBe(2);
    expect(outline.nodes["reglas/pagos"].worstSeverity).toBe("warning");
    expect(outline.nodes["reglas/horario"].change).toBe("modified");
    expect(outline.nodes.ejemplos.change).toBeNull();
  });
});

describe("searchOutline", () => {
  const parsed = parsePrompt(text);

  it("returns null without a query", () => {
    expect(searchOutline(parsed, "  ")).toBeNull();
  });

  it("matches titles and text ignoring accents, keeping ancestors", () => {
    expect([...searchOutline(parsed, "nequí")!].sort()).toEqual(["reglas", "reglas/pagos"]);
    expect([...searchOutline(parsed, "ejemplos")!]).toEqual(["ejemplos"]);
  });
});
