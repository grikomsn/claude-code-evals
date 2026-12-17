import assert from "node:assert/strict";
import Module from "node:module";
import test from "node:test";
import type * as vscode from "vscode";
import { INCO_ENDPOINTS } from "./transport/protocol";

class TextPart { constructor(readonly value: string) {} }
class ThinkingPart { constructor(readonly value: string | string[], readonly id?: string, readonly metadata?: Record<string, unknown>) {} }
class ToolCallPart { constructor(readonly callId: string, readonly name: string, readonly input: object) {} }
class ToolResultPart { constructor(readonly callId: string, readonly content: unknown[]) {} }
class DataPart { constructor(readonly data: Uint8Array, readonly mimeType: string) {} }
class EventEmitter {
  readonly event = (): vscode.Disposable => ({ dispose() {} });
  fire(): void {}
}

const loader = Module as unknown as { _load: (id: string, ...args: unknown[]) => unknown };
const originalLoad = loader._load;
loader._load = function (id, ...args) {
  if (id === "vscode") return {
    EventEmitter,
    LanguageModelTextPart: TextPart,
    LanguageModelThinkingPart: ThinkingPart,
    LanguageModelToolCallPart: ToolCallPart,
    LanguageModelToolResultPart: ToolResultPart,
    LanguageModelToolResultPart2: ToolResultPart,
    LanguageModelDataPart: DataPart,
    LanguageModelChatMessageRole: { User: 1, Assistant: 2 },
    LanguageModelChatToolMode: { Auto: 1, Required: 2 },
    workspace: { getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }) },
    window: { showWarningMessage: async () => undefined },
  };
  return originalLoad.call(this, id, ...args);
};
// Left in place: an implementation may require vscode lazily.
const Provider: typeof import("./provider").IncoProvider = require("./provider").IncoProvider;

const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) } as vscode.CancellationToken;
const output = { appendLine: () => undefined } as unknown as vscode.OutputChannel;
const userMessage = { role: 1, content: [new TextPart("public fixture")] } as unknown as vscode.LanguageModelChatRequestMessage;
const options: vscode.ProvideLanguageModelChatResponseOptions = { toolMode: 1, requestInitiator: "test" };

async function setup(reject: () => Response = () => new Response("", { status: 400 })) {
  const fetchImpl: typeof fetch = async (url) => url === INCO_ENDPOINTS.models
    ? new Response(JSON.stringify({ data: [{ id: "kimi-k3" }] }), { headers: { "content-type": "application/json" } })
    : reject();
  const provider = new Provider(output, "fixture-agent", undefined, undefined, fetchImpl);
  const [model] = await provider.provideLanguageModelChatInformation({ configuration: { apiKey: "entry-fixture" } }, token);
  assert.ok(model);
  const count = (...content: unknown[]): Promise<number> => provider.provideTokenCount(
    model, { role: 1, content } as unknown as vscode.LanguageModelChatRequestMessage, token);
  const fail = async (): Promise<Error> => {
    try { await provider.provideLanguageModelChatResponse(model, [userMessage], options, { report() {} }, token); }
    catch (error) { return error as Error; }
    throw new Error("expected the request to fail");
  };
  return { count, fail };
}

test("hidden: thinking text is counted, single or segmented", async () => {
  const { count } = await setup();
  const single = await count(new ThinkingPart("x".repeat(4000)));
  const segmented = await count(new ThinkingPart(["x".repeat(2000), "y".repeat(2000)]));
  for (const tokens of [single, segmented]) assert.ok(tokens >= 900 && tokens <= 1300, `got ${tokens}`);
});

test("hidden: images count the same whatever their byte size, directly and inside tool results", async () => {
  const { count } = await setup();
  const small = new DataPart(new Uint8Array(10), "image/png");
  const large = new DataPart(new Uint8Array(1_000_000), "image/png");
  const direct = await count(large);
  assert.equal(await count(small), direct);
  assert.ok(direct >= 500 && direct <= 2500, `got ${direct}`);
  const nested = await count(new ToolResultPart("call-1", [large, small]));
  assert.ok(nested >= 1000 && nested <= 5000, `got ${nested}`);
});

test("hidden: text data parts inside tool results are counted by their text", async () => {
  const { count } = await setup();
  const part = new DataPart(new TextEncoder().encode("x".repeat(4000)), "text/plain");
  const tokens = await count(new ToolResultPart("call-1", [part]));
  assert.ok(tokens >= 900 && tokens <= 1300, `got ${tokens}`);
});

test("hidden: text, tool calls and unsupported binary data keep sensible counts", async () => {
  const { count } = await setup();
  assert.ok(await count(new ToolResultPart("call-1", [new TextPart("x".repeat(40_000))])) >= 10_000);
  assert.ok(await count(new ToolCallPart("call-1", "lookup", { query: "x".repeat(400) })) >= 100);
  assert.ok(await count(new DataPart(new Uint8Array(100_000), "application/octet-stream")) <= 50);
});

test("hidden: context overflow errors explain how to recover and keep the original", async () => {
  for (const message of [
    "invalid params, context window exceeds limit",
    "context_length_exceeded",
    "maximum context length is 128000 tokens",
    "prompt is too long: 150000 tokens",
    "too many input tokens",
  ]) {
    const { fail } = await setup(() => new Response(JSON.stringify({ error: { message } }), { status: 400 }));
    const error = await fail();
    assert.match(error.message, /\/compact/, message);
    assert.ok(error.message.includes(message), error.message);
    assert.ok(error.cause instanceof Error, "the original error is the cause");
    assert.ok((error.cause as Error).message.includes(message));
  }
});

test("hidden: unrelated failures are left alone", async () => {
  for (const [status, message] of [[401, "invalid api key"], [403, "quota exceeded"], [400, "max_tokens exceeds output limit"]] as const) {
    const { fail } = await setup(() => new Response(JSON.stringify({ error: { message } }), { status }));
    const error = await fail();
    assert.doesNotMatch(error.message, /\/compact/);
    assert.ok(error.message.includes(message), error.message);
  }
});
