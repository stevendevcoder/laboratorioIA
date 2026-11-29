/**
 * Template variables: {{nombre}} placeholders resolved by the lab.
 * Expressions that start with "$" (e.g. n8n's {{ $('Nodo').item.json.x }}) are
 * external: the lab never resolves them and leaves them untouched.
 */

export const VARIABLE_PATTERN = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
export const EXTERNAL_EXPRESSION_PATTERN = /\{\{\s*\$[^}]*\}\}/g;

export type VariableOccurrence = { name: string; index: number; raw: string };

export function findVariables(text: string): VariableOccurrence[] {
  return [...text.matchAll(VARIABLE_PATTERN)].map((m) => ({
    name: m[1],
    index: m.index,
    raw: m[0],
  }));
}

export function findExternalExpressions(text: string): { index: number; raw: string }[] {
  return [...text.matchAll(EXTERNAL_EXPRESSION_PATTERN)].map((m) => ({ index: m.index, raw: m[0] }));
}

export type RenderResult = {
  output: string;
  /** Variable names that were replaced. */
  used: string[];
  /** Variables present in the text without a value; left as-is. */
  missing: string[];
  /** Variables replaced with an empty value. */
  empty: string[];
};

export function renderTemplate(text: string, values: Record<string, string>): RenderResult {
  const used = new Set<string>();
  const missing = new Set<string>();
  const empty = new Set<string>();
  const output = text.replace(VARIABLE_PATTERN, (raw, name: string) => {
    if (!Object.hasOwn(values, name)) {
      missing.add(name);
      return raw;
    }
    used.add(name);
    if (values[name].trim() === "") empty.add(name);
    return values[name];
  });
  return { output, used: [...used], missing: [...missing], empty: [...empty] };
}

export function isValidVariableName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}
