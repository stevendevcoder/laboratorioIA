import "server-only";
import { approxTokens } from "@/lib/prompts/tokens";
import { describeHttpError, ProviderError, type ProviderAdapter, type ProviderContext } from "./types";

const DEFAULT_BASE_URL = "http://127.0.0.1:11434";

function baseUrl(ctx: ProviderContext) {
  return (ctx.baseUrl || process.env.OLLAMA_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
}

async function call<T>(ctx: ProviderContext, path: string, init?: RequestInit, timeoutMs = 10_000): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl(ctx)}${path}`, {
      ...init,
      signal: ctx.signal ?? AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch {
    throw new ProviderError(`Ollama no responde en ${baseUrl(ctx)}. ¿Está abierto?`);
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new ProviderError(describeHttpError(response.status, detail), response.status);
  }
  return (await response.json()) as T;
}

type ChatResponse = {
  message?: { content?: string };
  prompt_eval_count?: number;
  eval_count?: number;
  done_reason?: string;
};

export const ollamaAdapter: ProviderAdapter = {
  kind: "OLLAMA",
  label: "Ollama (local)",
  needsApiKey: false,
  defaultBaseUrl: DEFAULT_BASE_URL,

  async chat(request, ctx) {
    // Ollama does not size the context to the prompt; a small window would cut a long
    // system prompt. Use the model's configured window or one sized to this request.
    const estimate =
      approxTokens(request.system) + request.messages.reduce((sum, m) => sum + approxTokens(m.content), 0);
    const numCtx = request.params.contextWindow ?? Math.max(8192, Math.ceil((estimate * 1.25 + request.params.maxTokens) / 1024) * 1024);

    const started = performance.now();
    const data = await call<ChatResponse>(
      ctx,
      "/api/chat",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: request.model,
          stream: false,
          messages: [
            ...(request.system ? [{ role: "system", content: request.system }] : []),
            ...request.messages,
          ],
          options: {
            num_ctx: numCtx,
            num_predict: request.params.maxTokens,
            ...(request.params.temperature !== undefined ? { temperature: request.params.temperature } : {}),
          },
        }),
      },
      10 * 60_000,
    );

    return {
      text: data.message?.content ?? "",
      usage: {
        inputTokens: data.prompt_eval_count ?? 0,
        outputTokens: data.eval_count ?? 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
      latencyMs: performance.now() - started,
      stopReason: data.done_reason ?? null,
      notice: data.done_reason === "length" ? "La respuesta se cortó por el límite de tokens. Sube «Máx. tokens»." : undefined,
    };
  },

  async listModels(ctx) {
    const { models = [] } = await call<{ models?: { name: string }[] }>(ctx, "/api/tags");
    return models.map((m) => ({
      modelId: m.name,
      displayName: m.name,
      contextWindow: null,
      maxOutputTokens: null,
      pricing: { inputPerMTok: 0, outputPerMTok: 0, cacheReadPerMTok: 0, cacheWritePerMTok: 0, sourceUrl: "local" },
    }));
  },

  async testConnection(ctx) {
    const { version } = await call<{ version?: string }>(ctx, "/api/version");
    const models = await this.listModels(ctx);
    return `Ollama ${version ?? ""} activo: ${models.length} modelos descargados.`;
  },
};
