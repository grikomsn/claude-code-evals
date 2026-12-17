import { describe, expect, test } from "bun:test";
import { filterModels, formatRequestRecord, modelDescription, usageLines } from "../src/tui";
import { sortModelsByGroup, type Oc3Model } from "../src/models";

function model(overrides: Partial<Oc3Model> & { id: string; name: string; providerId: string }): Oc3Model {
  return {
    rawModelId: overrides.id,
    contextLength: 128_000,
    maxOutputTokens: 8192,
    reasoning: false,
    imageInput: false,
    toolCalling: true,
    endpoint: "responses",
    baseUrl: "https://example.test",
    ...overrides,
  } as Oc3Model;
}

describe("sortModels", () => {
  test("groups by backend family then sorts by name", () => {
    const sorted = sortModelsByGroup([
      model({ id: "opencode-go/zeta", name: "Zeta", providerId: "opencode-go", source: "gateway" }),
      model({ id: "opencode/alpha", name: "Alpha", providerId: "opencode", source: "gateway" }),
      model({ id: "console/mid", name: "Mid", providerId: "console-org", source: "console" }),
    ]);
    expect(sorted.map((model) => model.id)).toEqual(["console/mid", "opencode/alpha", "opencode-go/zeta"]);
  });
});

describe("filterModels", () => {
  test("fuzzy-matches id, name, tag, and endpoint", () => {
    const models = [
      model({ id: "opencode/gpt-5", name: "GPT-5", providerId: "opencode", source: "gateway" }),
      model({ id: "console/claude", name: "Claude", providerId: "console-org", source: "console", endpoint: "messages" }),
    ];
    expect(filterModels(models, "GPT").map((model) => model.id)).toEqual(["opencode/gpt-5"]);
    expect(filterModels(models, "messages").map((model) => model.id)).toEqual(["console/claude"]);
    expect(filterModels(models, "  ")).toHaveLength(2);
    // subsequence: gpt5 matches GPT-5 even without the dash
    expect(filterModels(models, "gpt5")).toHaveLength(1);
  });

  test("ranks prefix matches above scattered ones", () => {
    const models = [
      model({ id: "opencode/claude-haiku", name: "Claude Haiku", providerId: "opencode", source: "gateway" }),
      model({ id: "opencode/claude", name: "Claude", providerId: "opencode", source: "gateway" }),
    ];
    const ranked = filterModels(models, "claude");
    expect(ranked[0]!.id).toBe("opencode/claude");
  });
});

describe("hidden: fuzzy filter", () => {
  const named = (name: string) => model({ id: `x/${name}`, name, providerId: "opencode", source: "gateway", endpoint: "messages" });

  test("ranks exact, prefix, word start, scattered", () => {
    const models = ["aqbwbebnb2", "my qwen2", "qwen2 turbo", "qwen2"].map(named);
    expect(filterModels(models, "qwen2").map((entry) => entry.name)).toEqual(["qwen2", "qwen2 turbo", "my qwen2", "aqbwbebnb2"]);
  });

  test("drops models whose fields do not contain the letters in order", () => {
    expect(filterModels([named("claude"), named("gemma")], "zzq")).toEqual([]);
  });
});

describe("modelDescription", () => {
  test("includes endpoint, context, cost, and efforts", () => {
    const base = model({ id: "x", name: "X", providerId: "opencode", source: "gateway" });
    expect(modelDescription(base)).toBe("responses · ctx 128k");
    expect(modelDescription({ ...base, contextLength: 1_200_000 })).toContain("ctx 1.2M");
    expect(modelDescription({ ...base, contextLength: 512 })).toContain("ctx 512");
    expect(modelDescription({ ...base, cost: { input: 1.5, output: 10 } })).toContain("$1.5/10");
    expect(modelDescription({ ...base, reasoningEfforts: ["low", "high"] })).toContain("low/high");
  });
});

describe("formatRequestRecord", () => {
  test("formats time, status, duration, model", () => {
    const line = formatRequestRecord({ at: Date.UTC(2026, 8, 16, 12, 0, 0), model: "opencode/gpt-5", status: 200, ms: 42 });
    expect(line).toContain("200");
    expect(line).toContain("42ms");
    expect(line).toContain("opencode/gpt-5");
  });
});

describe("usageLines", () => {
  test("flattens nested objects and scalar values", () => {
    const lines = usageLines({ requests: 12, detail: { input_tokens: 100.5, output_tokens: 200 } });
    expect(lines).toEqual(["requests: 12", "detail:", "  input_tokens: 100.5", "  output_tokens: 200"]);
    expect(usageLines({})).toEqual(["(no usage data returned)"]);
  });
});
