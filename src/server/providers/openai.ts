import "server-only";
import OpenAI from "openai";
import { describeHttpError, ensureUserFirst, ProviderError, type ProviderAdapter, type ProviderContext } from "./types";

function client(ctx: ProviderContext) {
  if (!ctx.apiKey) throw new ProviderError("Falta la API key de OpenAI. Configúrala en Ajustes.");
  return new OpenAI({ apiKey: ctx.apiKey, baseURL: ctx.baseUrl || undefined, maxRetries: 2 });
}

export function wrapOpenAIError(error: unknown, provider: string): never {
  if (error instanceof OpenAI.APIError) {
    throw new ProviderError(describeHttpError(error.status, error.message), error.status);
  }
  if (error instanceof Error && error.name === "AbortError") throw new ProviderError("Solicitud cancelada.");
  throw new ProviderError(error instanceof Error ? error.message : `Error desconocido de ${provider}.`);
}

export const openaiAdapter: ProviderAdapter = {
  kind: "OPENAI",
  label: "OpenAI",
  needsApiKey: true,

  async chat(request, ctx) {
    const api = client(ctx);
    const started = performance.now();
    try {
      // Responses API (recommended by OpenAI for text generation).
      const response = await api.responses.create(
        {
          model: request.model,
          instructions: request.system || null,
          input: ensureUserFirst(request.messages).map((m) => ({ role: m.role, content: m.content })),
          max_output_tokens: request.params.maxTokens,
          store: false,
          ...(request.params.temperature !== undefined ? { temperature: request.params.temperature } : {}),
          // Only reasoning models accept it; the lab sends it only when the user picks a level.
          ...(request.params.effort ? { reasoning: { effort: request.params.effort } } : {}),
        },
        { signal: ctx.signal },
      );

      const usage = response.usage;
      const cached = usage?.input_tokens_details?.cached_tokens ?? 0;
      // input_tokens includes cached tokens. OpenAI publishes no separate cache-write price,
      // so cache writes are billed inside inputTokens at the regular input rate.
      return {
        text: response.output_text ?? "",
        usage: {
          inputTokens: Math.max(0, (usage?.input_tokens ?? 0) - cached),
          outputTokens: usage?.output_tokens ?? 0,
          cacheReadTokens: cached,
          cacheWriteTokens: 0,
        },
        latencyMs: performance.now() - started,
        stopReason: response.status ?? null,
        notice:
          response.status === "incomplete"
            ? `Respuesta incompleta${response.incomplete_details?.reason ? ` (${response.incomplete_details.reason})` : ""}. Sube «Máx. tokens».`
            : undefined,
      };
    } catch (error) {
      wrapOpenAIError(error, "OpenAI");
    }
  },

  async listModels(ctx) {
    try {
      const models = [];
      for await (const model of client(ctx).models.list()) {
        models.push({ modelId: model.id, displayName: model.id, contextWindow: null, maxOutputTokens: null });
      }
      return models.sort((a, b) => a.modelId.localeCompare(b.modelId));
    } catch (error) {
      wrapOpenAIError(error, "OpenAI");
    }
  },

  async testConnection(ctx) {
    const models = await this.listModels(ctx);
    return `Conexión correcta: ${models.length} modelos disponibles.`;
  },
};
