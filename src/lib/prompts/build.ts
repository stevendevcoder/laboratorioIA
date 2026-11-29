import { removeSections } from "./sections";
import { renderTemplate } from "./variables";

export type BuildPromptInput = {
  template: string;
  variables: Record<string, string>;
  disabledSectionKeys?: string[];
};

export type BuiltPrompt = {
  /** Exact system prompt sent to the model. */
  content: string;
  used: string[];
  missing: string[];
  empty: string[];
  disabledSectionKeys: string[];
};

export function buildSystemPrompt({ template, variables, disabledSectionKeys = [] }: BuildPromptInput): BuiltPrompt {
  const reduced = removeSections(template, disabledSectionKeys).replace(/^﻿/, "");
  const rendered = renderTemplate(reduced, variables);
  return {
    content: rendered.output,
    used: rendered.used,
    missing: rendered.missing,
    empty: rendered.empty,
    disabledSectionKeys: [...disabledSectionKeys].sort(),
  };
}
