import "server-only";
import OpenAI from "openai";
import { wrapOpenAIError } from "./openai";
import { describeHttpError, ensureUserFirst, ProviderError, type ProviderAdapter, type ProviderContext, type RemoteModel } from "./types";

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

function baseUrl(ctx: ProviderContext) {
  return (ctx.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, "");
}

type OpenRouterModel = {
  id: string;
  name?: string;
  context_length?: number | null;
  pricing?: {
    prompt?: string;
    completion?: string;
    input_cache_read?: string;
    input_cache_write?: string;
  };
  top_provider?: { max_completion_tokens?: number | null };
};

/** OpenRouter publishes USD per token as decimal strings. */
function perMTok(value: string | undefined): number | null {
  if (value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n * 1_000_000 : null;
}

export const openrouterAdapter: ProviderAdapter = {
  kind: "OPENROUTER",
  label: "OpenRouter",
  needsApiKey: true,
  defaultBaseUrl: DEFAULT_BASE_URL,

  async chat(request, ctx) {
    if (!ctx.apiKey) throw new ProviderError("Falta la API key de OpenRouter. Configúrala en Ajustes.");
    const api = new OpenAI({ apiKey: ctx.apiKey, baseURL: baseUrl(ctx), maxRetries: 2 });
    const started = performance.now();
    try {
      const response = await api.chat.completions.create(
        {
          model: request.model,
          messages: [
            ...(request.system ? [{ role: "system" as const, content: request.system }] : []),
            ...ensureUserFirst(request.messages),
          ],
          max_tokens: request.params.maxTokens,
          ...(request.params.temperature !== undefined ? { temperature: request.params.temperature } : {}),
        },
        { signal: ctx.signal },
      );

      const usage = response.usage as
        | (OpenAI.CompletionUsage & { cost?: number })
        | undefined;
      const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0;
      const choice = response.choices[0];
      return {
        text: choice?.message?.content ?? "",
        usage: {
          inputTokens: Math.max(0, (usage?.prompt_tokens ?? 0) - cached),
          outputTokens: usage?.completion_tokens ?? 0,
          cacheReadTokens: cached,
          cacheWriteTokens: 0,
        },
        latencyMs: performance.now() - started,
        stopReason: choice?.finish_reason ?? null,
        providerCostUsd: typeof usage?.cost === "number" ? usage.cost : undefined,
        notice: choice?.finish_reason === "length" ? "La respuesta se cortó por el límite de tokens. Sube «Máx. tokens»." : undefined,
      };
    } catch (error) {
      wrapOpenAIError(error, "OpenRouter");
    }
  },

  async listModels(ctx) {
    const response = await fetch(`${baseUrl(ctx)}/models`, {
      headers: ctx.apiKey ? { Authorization: `Bearer ${ctx.apiKey}` } : {},
      signal: ctx.signal ?? AbortSignal.timeout(15000),
      cache: "no-store",
    });
    if (!response.ok) throw new ProviderError(describeHttpError(response.status), response.status);
    const { data = [] } = (await response.json()) as { data?: OpenRouterModel[] };
    return data.map((m): RemoteModel => {
      const input = perMTok(m.pricing?.prompt);
      const output = perMTok(m.pricing?.completion);
      return {
        modelId: m.id,
        displayName: m.name || m.id,
        contextWindow: m.context_length ?? null,
        maxOutputTokens: m.top_provider?.max_completion_tokens ?? null,
        pricing:
          input !== null && output !== null
            ? {
                inputPerMTok: input,
                outputPerMTok: output,
                cacheReadPerMTok: perMTok(m.pricing?.input_cache_read),
                cacheWritePerMTok: perMTok(m.pricing?.input_cache_write),
                sourceUrl: `${baseUrl(ctx)}/models`,
              }
            : undefined,
      };
    });
  },

  async testConnection(ctx) {
    const models = await this.listModels(ctx);
    return `OpenRouter responde: ${models.length} modelos. La API key se valida en la primera llamada.`;
  },
};
