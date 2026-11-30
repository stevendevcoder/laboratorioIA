/**
 * Where the prompt text comes from: the working copy on disk of a variant
 * (country) or a saved version.
 *
 * Stored as a string in conversation settings and comparison scenarios:
 * - "working"              → working copy of the agent's active variant (older chats)
 * - "working:<variantId>"  → working copy of that variant
 * - anything else          → a PromptVersion id
 */
export type PromptSource = { type: "working"; variantId?: string } | { type: "version"; versionId: string };

const WORKING = "working";
const WORKING_PREFIX = "working:";

export function isWorkingSource(source: string): boolean {
  return source === WORKING || source.startsWith(WORKING_PREFIX);
}

export function parsePromptSource(source: string): PromptSource {
  if (source === WORKING) return { type: "working" };
  if (source.startsWith(WORKING_PREFIX)) {
    const variantId = source.slice(WORKING_PREFIX.length);
    return variantId ? { type: "working", variantId } : { type: "working" };
  }
  return { type: "version", versionId: source };
}
