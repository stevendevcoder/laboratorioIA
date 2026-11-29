/** Spanish labels for enum values, safe to use in client components. */

export const PROMPT_STATUS_LABELS = {
  DRAFT: "Borrador",
  CANDIDATE: "Candidata",
  PRODUCTION: "Producción",
} as const;

export type PromptStatusName = keyof typeof PROMPT_STATUS_LABELS;

export const PROVIDER_LABELS = {
  ANTHROPIC: "Anthropic",
  OPENAI: "OpenAI",
  OPENROUTER: "OpenRouter",
  OLLAMA: "Ollama (local)",
} as const;

export type ProviderKindName = keyof typeof PROVIDER_LABELS;

export const TIME_ZONES = [
  "America/Bogota",
  "America/Mexico_City",
  "America/Argentina/Buenos_Aires",
  "America/Lima",
  "America/Santiago",
  "America/Caracas",
  "America/Guayaquil",
  "America/New_York",
  "Europe/Madrid",
  "UTC",
] as const;
