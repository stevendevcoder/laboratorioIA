import type { Usage } from "@/lib/pricing/cost";

export type ProviderKindName = "ANTHROPIC" | "OPENAI" | "OPENROUTER" | "OLLAMA";

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type ChatParams = {
  maxTokens: number;
  /** Only sent when the model supports it. */
  temperature?: number;
  /** Anthropic effort / OpenAI reasoning effort, when set. */
  effort?: "low" | "medium" | "high";
  /** Ollama context window (num_ctx). */
  contextWindow?: number;
};

export type ChatRequest = {
  model: string;
  system: string;
  messages: ChatTurn[];
  params: ChatParams;
};

export type ChatResult = {
  text: string;
  usage: Usage;
  latencyMs: number;
  stopReason: string | null;
  /** Cost reported by the provider itself (OpenRouter), in USD. */
  providerCostUsd?: number;
  /** Non-fatal notice for the UI (e.g. truncated output, refusal). */
  notice?: string;
};

export type ProviderContext = {
  apiKey?: string;
  baseUrl?: string;
  signal?: AbortSignal;
};

export type RemoteModel = {
  modelId: string;
  displayName: string;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  /** USD per million tokens, when the provider publishes it through its API. */
  pricing?: {
    inputPerMTok: number;
    outputPerMTok: number;
    cacheReadPerMTok: number | null;
    cacheWritePerMTok: number | null;
    sourceUrl: string;
  };
};

export interface ProviderAdapter {
  kind: ProviderKindName;
  label: string;
  needsApiKey: boolean;
  defaultBaseUrl?: string;
  chat(request: ChatRequest, ctx: ProviderContext): Promise<ChatResult>;
  listModels(ctx: ProviderContext): Promise<RemoteModel[]>;
  /** Cheap request that validates connectivity (and the key, where possible). */
  testConnection(ctx: ProviderContext): Promise<string>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Human-readable Spanish message for HTTP errors returned by providers. */
export function describeHttpError(status: number | undefined, detail?: string): string {
  const suffix = detail ? ` Detalle: ${detail.slice(0, 300)}` : "";
  switch (status) {
    case 400:
      return `Solicitud rechazada por el proveedor (400).${suffix}`;
    case 401:
    case 403:
      return `API key inválida o sin permisos (${status}).${suffix}`;
    case 404:
      return `Modelo o recurso no encontrado (404). Revisa el identificador del modelo.${suffix}`;
    case 429:
      return `Límite de uso del proveedor alcanzado (429). Intenta de nuevo en unos minutos.${suffix}`;
    default:
      if (status && status >= 500) return `El proveedor tuvo un error interno (${status}).${suffix}`;
      return `Error del proveedor${status ? ` (${status})` : ""}.${suffix}`;
  }
}

/**
 * The first turn must come from the user for every provider we support.
 * Conversations that start with the agent (e.g. imported ones) get a neutral opener.
 */
export function ensureUserFirst(messages: ChatTurn[]): ChatTurn[] {
  if (messages.length > 0 && messages[0].role === "assistant") {
    return [{ role: "user", content: "[El cliente inició la conversación]" }, ...messages];
  }
  return messages;
}
