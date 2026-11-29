/** Client-side shapes for the comparator (server views live in src/server/comparisons.ts). */

export type ComparatorModel = {
  id: string;
  modelId: string;
  label: string;
  providerKind: string;
  hasKey: boolean;
  supportsTemperature: boolean;
  maxOutputTokens: number | null;
  inputPerMTok: number | null;
  outputPerMTok: number | null;
};

export type ComparatorScenario = {
  source: string;
  modelRefId: string;
  maxTokens: number;
  temperature: number | null;
  effort: "low" | "medium" | "high" | null;
  disabledSectionKeys: string[];
};

export type ComparatorConversation = { id: string; title: string; updatedAt: string; messages: number; source: string };

export type ComparisonListItem = {
  id: string;
  title: string;
  status: string;
  interrupted: boolean;
  createdAt: string;
  turns: number;
  models: string[];
  winner: string | null;
};
