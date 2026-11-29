/** Client-side shapes shared by the playground components (mirrors src/server/conversations.ts). */

import type { CheckOutcome } from "@/lib/evals/deterministic";
import type { ParsedOutput } from "@/lib/output/parse";

export type PlaygroundSettings = {
  source: string;
  modelRefId: string | null;
  maxTokens: number;
  temperature: number | null;
  effort: "low" | "medium" | "high" | null;
  disabledSectionKeys: string[];
  typing: boolean;
};

export type PlaygroundMessage = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  parsed: (ParsedOutput & { notice?: string; checks?: CheckOutcome[]; budgetWarning?: string }) | null;
  createdAt: string;
  siblingIndex: number;
  siblingCount: number;
  prevSiblingId: string | null;
  nextSiblingId: string | null;
  renderedPromptId: string | null;
  llm: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    latencyMs: number;
    costUsd: number | null;
  } | null;
};

export type PlaygroundConversation = {
  id: string;
  title: string;
  settings: PlaygroundSettings;
  messages: PlaygroundMessage[];
};

export type PlaygroundModel = {
  id: string;
  label: string;
  providerKind: string;
  hasKey: boolean;
  supportsTemperature: boolean;
  maxOutputTokens: number | null;
};

export type SectionOption = { key: string; title: string; level: number };
