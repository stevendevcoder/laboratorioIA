import { describe, expect, it } from "vitest";
import { isWorkingSource, parsePromptSource } from "./source";

describe("prompt source", () => {
  it("reads the legacy working source", () => {
    expect(parsePromptSource("working")).toEqual({ type: "working" });
    expect(isWorkingSource("working")).toBe(true);
  });

  it("reads a variant working source", () => {
    expect(parsePromptSource("working:var_1")).toEqual({ type: "working", variantId: "var_1" });
    expect(isWorkingSource("working:var_1")).toBe(true);
  });

  it("treats anything else as a version id", () => {
    expect(parsePromptSource("cmx3l7nqy0003")).toEqual({ type: "version", versionId: "cmx3l7nqy0003" });
    expect(isWorkingSource("cmx3l7nqy0003")).toBe(false);
  });
});
