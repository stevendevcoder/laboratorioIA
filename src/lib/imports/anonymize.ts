/**
 * Local, rule-based anonymization for imported conversations. Nothing is sent
 * to external services. Rules are conservative: they prefer replacing too much
 * over leaking personal data.
 */

export type AnonymizeOptions = {
  /** Names known from metadata (e.g. the contact name); every word is replaced. */
  knownNames?: string[];
};

export const PLACEHOLDERS = {
  email: "[CORREO]",
  phone: "[TELÉFONO]",
  address: "[DIRECCIÓN]",
  name: "[NOMBRE]",
  url: "[ENLACE]",
  document: "[DOCUMENTO]",
} as const;

const EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[\p{L}]{2,}/gu;
const URL = /\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+/giu;
// 7+ digits, optionally with +country code, spaces, dots, dashes or parentheses.
const PHONE = /(?<![\p{L}\d])(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{1,4}\)?[\s.-]?){1,4}\d{3,4}[\s.-]?\d{3,4}(?![\p{L}\d])/gu;
const DOCUMENT = /\b(?:c\.?\s?c\.?|c[eé]dula|dni|nit|documento)\s*(?:n[oº°.]*\s*)?:?\s*\d[\d.\s-]{5,}\d/giu;
const ADDRESS =
  /\b(?:calle|cl|carrera|cra|kr|cr|avenida|av|diagonal|dg|transversal|tv|manzana|mz|barrio|b\/)\.?\s+\d+[\p{L}]?(?:\s*(?:bis|sur|norte|este|oeste))?(?:\s*(?:#|n[oº°]\.?|número)\s*\d+[\p{L}]?(?:\s*-\s*\d+)?)?(?:[^\n.,;]{0,40})?/giu;
// Lead words in any case; the name itself must be capitalized.
const SELF_NAME =
  /\b([Mm]e llamo|[Mm]i nombre es|[Ss]oy (?:la|el)?\s?)\s*([A-ZÁÉÍÓÚÑ][\p{Ll}]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{Ll}]+)?)/gu;

const NOT_NAMES = new Set(["Una", "Un", "La", "El", "De", "Muy", "Yo", "Mamá", "Papá", "Cliente", "Nueva", "Nuevo"]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function anonymizeText(text: string, options: AnonymizeOptions = {}): string {
  let out = text
    .replace(EMAIL, PLACEHOLDERS.email)
    .replace(URL, PLACEHOLDERS.url)
    .replace(DOCUMENT, PLACEHOLDERS.document)
    .replace(ADDRESS, PLACEHOLDERS.address)
    .replace(PHONE, (match) => (match.replace(/\D/g, "").length >= 7 ? PLACEHOLDERS.phone : match));

  const words = new Set(
    (options.knownNames ?? [])
      .flatMap((n) => n.split(/\s+/))
      .map((w) => w.trim())
      .filter((w) => w.length >= 3 && !NOT_NAMES.has(w)),
  );
  for (const word of words) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\d])${escapeRegex(word)}(?![\\p{L}\\d])`, "giu"), PLACEHOLDERS.name);
  }

  out = out.replace(SELF_NAME, (match, lead: string, name: string) => {
    const first = name.split(/\s+/)[0];
    return NOT_NAMES.has(first) ? match : `${lead}${lead.endsWith(" ") ? "" : " "}${PLACEHOLDERS.name}`;
  });

  return out;
}
