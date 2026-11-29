import { countTokens } from "gpt-tokenizer";

/**
 * Approximate token count using OpenAI's o200k_base encoding.
 * Other providers tokenize differently, so the UI must show this as "≈".
 */
export function approxTokens(text: string): number {
  if (text === "") return 0;
  try {
    // Treat special-token strings like "<|endoftext|>" as plain text.
    return countTokens(text, { disallowedSpecial: new Set() });
  } catch {
    return Math.ceil(text.length / 4);
  }
}
