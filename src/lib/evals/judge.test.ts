import { describe, expect, it } from "vitest";
import { parseCsvExport, parseJsonExport } from "@/lib/imports/parse";
import { DEFAULT_RUBRIC_CRITERIA, buildJudgePrompt, parseJudgeOutput } from "./judge";

const criteria = DEFAULT_RUBRIC_CRITERIA.slice(0, 2);

describe("judge", () => {
  it("builds a prompt with criteria, expectations and the response", () => {
    const { system, user } = buildJudgePrompt({
      criteria,
      conversation: [{ role: "user", content: "Hola" }],
      response: "¡Hola! ¿En qué te ayudo?",
      expectedBehavior: "Saluda y se presenta como asistente con IA.",
    });
    expect(system).toContain('"naturalidad"');
    expect(user).toContain("CLIENTE: Hola");
    expect(user).toContain("se presenta como asistente con IA");
    expect(user).toContain("¡Hola! ¿En qué te ayudo?");
  });

  it("parses scores and averages them", () => {
    const raw = '```json\n{"scores":{"naturalidad":{"score":4,"justification":"Fluido."},"coherencia":{"score":"5","justification":"Responde."}},"summary":"Bien"}\n```';
    const result = parseJudgeOutput(raw, criteria);
    expect(result.scores.coherencia.score).toBe(5);
    expect(result.average).toBe(4.5);
    expect(result.summary).toBe("Bien");
  });

  it("rejects missing criteria, out-of-range scores and non-JSON output", () => {
    expect(() => parseJudgeOutput('{"scores":{"naturalidad":{"score":4}}}', criteria)).toThrow(/coherencia/);
    expect(() =>
      parseJudgeOutput('{"scores":{"naturalidad":{"score":9},"coherencia":{"score":1}}}', criteria),
    ).toThrow(/formato/);
    expect(() => parseJudgeOutput("Le doy un 4", criteria)).toThrow(/JSON/);
  });
});

describe("import parsing", () => {
  it("parses the JSON export format and sorts by date", () => {
    const { conversations, warnings } = parseJsonExport(
      JSON.stringify([
        {
          id: 7,
          contact_name: "Ana",
          paid: "si",
          messages: [
            { role: "agent", content: "Hola Ana", created_at: "2026-01-01T10:01:00Z" },
            { role: "customer", content: "Hola", created_at: "2026-01-01T10:00:00Z" },
            { role: "system", content: "x" },
          ],
        },
        { id: 8, messages: [] },
      ]),
    );
    expect(conversations).toHaveLength(1);
    expect(conversations[0]).toMatchObject({ externalId: "7", contactName: "Ana", paid: true });
    expect(conversations[0].messages.map((m) => m.role)).toEqual(["USER", "ASSISTANT"]);
    expect(warnings).toHaveLength(2);
  });

  it("parses CSV rows grouped by conversation", () => {
    const csv = "conversation_id,role,content,paid\n1,cliente,Hola,no\n1,agente,\"Hola, ¿cómo estás?\",\n2,user,Buenas,\n";
    const { conversations } = parseCsvExport(csv);
    expect(conversations).toHaveLength(2);
    expect(conversations[0].paid).toBe(false);
    expect(conversations[0].messages[1].content).toBe("Hola, ¿cómo estás?");
  });

  it("requires the mandatory CSV columns", () => {
    expect(() => parseCsvExport("id,texto\n1,hola")).toThrow(/conversation_id/);
  });
});
