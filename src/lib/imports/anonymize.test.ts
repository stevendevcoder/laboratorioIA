import { describe, expect, it } from "vitest";
import { anonymizeText } from "./anonymize";

describe("anonymizeText", () => {
  it("replaces emails, links and phone numbers", () => {
    const out = anonymizeText(
      "Escríbeme a ana.perez@mail.com o al +57 300 123 4567, también 3001234567. Mira www.ejemplo.com",
    );
    expect(out).toBe("Escríbeme a [CORREO] o al [TELÉFONO], también [TELÉFONO]. Mira [ENLACE]");
  });

  it("keeps short numbers such as prices, dates and times", () => {
    const text = "Cuesta 50.000, nací el 12/05/1990 y llego a las 5:30";
    expect(anonymizeText(text)).toBe(text);
  });

  it("replaces identity documents and street addresses", () => {
    expect(anonymizeText("Mi cédula 1.020.304.050")).toBe("Mi [DOCUMENTO]");
    expect(anonymizeText("Vivo en la Calle 45 # 12-30 apto 201, Bogotá")).toBe("Vivo en la [DIRECCIÓN], Bogotá");
    expect(anonymizeText("cra 7 n° 80-15")).toBe("[DIRECCIÓN]");
  });

  it("replaces known names in any case and self-introductions", () => {
    const out = anonymizeText("Hola soy Laura. laura necesita ayuda. Me llamo Pedro Gómez", {
      knownNames: ["Laura Martínez"],
    });
    expect(out).toBe("Hola soy [NOMBRE]. [NOMBRE] necesita ayuda. Me llamo [NOMBRE]");
  });

  it("does not replace names inside other words", () => {
    expect(anonymizeText("Analía y Ana", { knownNames: ["Ana"] })).toBe("Analía y [NOMBRE]");
  });
});
