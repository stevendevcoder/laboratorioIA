import "server-only";
import { anthropicAdapter } from "./anthropic";
import { ollamaAdapter } from "./ollama";
import { openaiAdapter } from "./openai";
import { openrouterAdapter } from "./openrouter";
import type { ProviderAdapter, ProviderKindName } from "./types";

const adapters: Record<ProviderKindName, ProviderAdapter> = {
  ANTHROPIC: anthropicAdapter,
  OPENAI: openaiAdapter,
  OPENROUTER: openrouterAdapter,
  OLLAMA: ollamaAdapter,
};

export function getAdapter(kind: ProviderKindName): ProviderAdapter {
  return adapters[kind];
}

export { ProviderError } from "./types";
export type { ChatRequest, ChatResult, ChatTurn, ChatParams, RemoteModel } from "./types";
