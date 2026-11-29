/**
 * Flattens a structured reply into "path → value" rows for the inspector,
 * so fields like `actualizar_custom_attributes.medio_pago` can be read at a glance.
 */

export type FieldRow = { path: string; value: string; empty: boolean };

function display(value: unknown): { value: string; empty: boolean } {
  if (value === null || value === undefined) return { value: "null", empty: true };
  if (typeof value === "string") return { value: value === "" ? '""' : value, empty: value === "" };
  if (Array.isArray(value) && value.length === 0) return { value: "[]", empty: true };
  if (typeof value === "object") return { value: JSON.stringify(value), empty: Object.keys(value).length === 0 };
  return { value: String(value), empty: false };
}

export function flattenFields(value: unknown, skipPaths: string[] = [], prefix = ""): FieldRow[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return prefix ? [{ path: prefix, ...display(value) }] : [];
  }
  const rows: FieldRow[] = [];
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (skipPaths.includes(path)) continue;
    if (child && typeof child === "object" && !Array.isArray(child) && Object.keys(child).length > 0) {
      rows.push(...flattenFields(child, skipPaths, path));
    } else {
      rows.push({ path, ...display(child) });
    }
  }
  return rows;
}
