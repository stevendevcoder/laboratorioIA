import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { describeHttpError, ensureUserFirst, ProviderError, type ProviderAdapter, type ProviderContext } from "./types";

function client(ctx: ProviderContext) {
  if (!ctx.apiKey) throw new ProviderError("Falta la API key de Anthropic. Configúrala en Ajustes.");
  return new Anthropic({ apiKey: ctx.apiKey, baseURL: ctx.baseUrl || undefined, maxRetries: 2 });
}

function wrap(error: unknown): never {
  if (error instanceof Anthropic.APIError) {
    throw new ProviderError(describeHttpError(error.status, error.message), error.status);
  }
  if (error instanceof Error && error.name === "AbortError") throw new ProviderError("Solicitud cancelada.");
  throw new ProviderError(error instanceof Error ? error.message : "Error desconocido de Anthropic.");
}

export const anthropicAdapter: ProviderAdapter = {
  kind: "ANTHROPIC",
  label: "Anthropic",
  needsApiKey: true,

  async chat(request, ctx) {
    const api = client(ctx);
    const started = performance.now();
    try {
      const response = await api.messages.create(
        {
          model: request.model,
          max_tokens: request.params.maxTokens,
          // The system prompt is stable across turns, so it is marked for prompt caching.
          system: request.system
            ? [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }]
            : undefined,
          messages: ensureUserFirst(request.messages),
          ...(request.params.temperature !== undefined ? { temperature: request.params.temperature } : {}),
          ...(request.params.effort ? { output_config: { effort: request.params.effort } } : {}),
        },
        { signal: ctx.signal },
      );

      const text = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("");

      let notice: string | undefined;
      if (response.stop_reason === "refusal") {
        const category = response.stop_details?.category;
        notice = `El modelo rechazó responder${category ? ` (categoría: ${category})` : ""}.`;
      } else if (response.stop_reason === "max_tokens") {
        notice = "La respuesta se cortó por el límite de tokens de salida. Sube «Máx. tokens».";
      }

      return {
        text,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
        },
        latencyMs: performance.now() - started,
        stopReason: response.stop_reason,
        notice,
      };
    } catch (error) {
      wrap(error);
    }
  },

  async listModels(ctx) {
    try {
      const models = [];
      for await (const model of client(ctx).models.list()) {
        models.push({
          modelId: model.id,
          displayName: model.display_name,
          contextWindow: model.max_input_tokens ?? null,
          maxOutputTokens: model.max_tokens ?? null,
        });
      }
      return models;
    } catch (error) {
      wrap(error);
    }
  },

  async testConnection(ctx) {
    const models = await this.listModels(ctx);
    return `Conexión correcta: ${models.length} modelos disponibles.`;
  },
};
