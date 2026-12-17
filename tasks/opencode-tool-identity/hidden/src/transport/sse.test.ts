import assert from "node:assert/strict";
import test from "node:test";
import { OpenCodeStreamParser } from "./sse";

test("reassembles fragmented chat text and tool arguments", () => {
  const parser = new OpenCodeStreamParser("chat-completions");
  assert.deepEqual(parser.push('data: {"choices":[{"delta":{"content":"hel'), []);
  const first = parser.push(
    'lo"}}]}\n\ndata: ' + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call", function: { name: "lookup", arguments: "{" } }] } }] }) + "\n\n",
  );
  assert.equal(first[0]?.text, "hello");
  const last = parser.push("data: " + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "}" } }] }, finish_reason: "tool_calls" }] }) + "\n\n");
  assert.equal(last[0]?.toolCalls?.[0]?.arguments, "{}");
});

test("parses Responses API text and completion events", () => {
  const parser = new OpenCodeStreamParser("responses");
  assert.deepEqual(parser.push("event: response.output_text.delta\ndata: {\"delta\":\"hello\"}\n\n"), [{ text: "hello" }]);
  assert.deepEqual(parser.push("event: response.completed\ndata: {\"response\":{\"status\":\"completed\",\"usage\":{\"input_tokens\":2}}}\n\n"), [{ usage: { input_tokens: 2 }, finishReason: "stop", done: true }]);
});

test("flushes Responses API tool calls with the completion event", () => {
  const parser = new OpenCodeStreamParser("responses");
  parser.push("event: response.output_item.added\ndata: {\"item\":{\"type\":\"function_call\",\"call_id\":\"call-1\",\"name\":\"lookup\"}}\n\n");
  parser.push("event: response.function_call_arguments.delta\ndata: {\"call_id\":\"call-1\",\"delta\":\"{}\"}\n\n");
  assert.deepEqual(parser.push("event: response.completed\ndata: {\"response\":{\"status\":\"completed\"}}\n\n"), [{ toolCalls: [{ id: "call-1", name: "lookup", arguments: "{}" }], finishReason: "stop", done: true }]);
});

test("recovers Responses API text from the completion event when deltas are absent", () => {
  const parser = new OpenCodeStreamParser("responses");
  const events = parser.push('event: response.completed\ndata: {"response":{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"final answer"}]}]}}\n\n');
  assert.equal(events[0].text, "final answer");
  assert.equal(parser.completed, true);
});

test("does not repeat completed Responses API text after a delta", () => {
  const parser = new OpenCodeStreamParser("responses");
  parser.push('event: response.output_text.delta\ndata: {"delta":"answer"}\n\n');
  const events = parser.push('event: response.completed\ndata: {"response":{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"answer"}]}]}}\n\n');
  assert.equal(events[0].text, undefined);
});

test("rejects truncated tool arguments instead of emitting a malformed call", () => {
  const parser = new OpenCodeStreamParser("chat-completions");
  parser.push('data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call","function":{"name":"lookup","arguments":"{\\"city\\":\\"Jak"}}]}}]}\n\n');
  assert.throws(() => parser.finish(), /incomplete arguments for tool lookup/);
});

test("normalizes a complete empty tool argument payload", () => {
  const parser = new OpenCodeStreamParser("chat-completions");
  const events = parser.push('data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call","function":{"name":"now","arguments":""}}]},"finish_reason":"tool_calls"}]}\n\n');
  assert.equal(events[0].toolCalls?.[0].arguments, "{}");
});

test("parses CRLF boundaries split across transport chunks", () => {
  const parser = new OpenCodeStreamParser("chat-completions");
  assert.deepEqual(parser.push('data: {"choices":[{"delta":{"content":"hello"}}]}\r'), []);
  assert.deepEqual(parser.push("\n\r\n"), [{ text: "hello" }]);
});

test("parses Messages text, reasoning, and tool calls", () => {
  const parser = new OpenCodeStreamParser("messages");
  assert.deepEqual(parser.push('data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"why"}}\n\n'), [{ reasoning: "why" }]);
  parser.push('data: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"call-1","name":"lookup"}}\n\n');
  parser.push('data: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{}"}}\n\n');
  assert.deepEqual(parser.push('data: {"type":"message_stop"}\n\n'), [{ done: true, finishReason: "stop", toolCalls: [{ id: "call-1", name: "lookup", arguments: "{}" }] }]);
});

test("merges Messages usage across start and delta events", () => {
  const parser = new OpenCodeStreamParser("messages");
  parser.push('data: {"type":"message_start","message":{"usage":{"input_tokens":12}}}\n\n');
  parser.push('data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":3}}\n\n');
  assert.deepEqual(parser.push('data: {"type":"message_stop"}\n\n'), [{ done: true, finishReason: "end_turn", toolCalls: [], usage: { input_tokens: 12, output_tokens: 3 } }]);
});


const added = (id: string, name: string): string =>
  `event: response.output_item.added\ndata: ${JSON.stringify({ item: { type: "function_call", call_id: id, name } })}\n\n`;
const delta = (id: string, text: string): string =>
  `event: response.function_call_arguments.delta\ndata: ${JSON.stringify({ call_id: id, delta: text })}\n\n`;
const done = (id: string, text: string): string =>
  `event: response.function_call_arguments.done\ndata: ${JSON.stringify({ call_id: id, arguments: text })}\n\n`;
const COMPLETED = 'event: response.completed\ndata: {"response":{"status":"completed","usage":{"input_tokens":2}}}\n\n';
const calls = (events: { toolCalls?: unknown[] }[]): unknown[] => events.flatMap((event) => event.toolCalls ?? []);

test("hidden: parallel Responses tool calls are emitted one by one as each completes", () => {
  const parser = new OpenCodeStreamParser("responses");
  parser.push(added("call-a", "lookup"));
  parser.push(added("call-b", "weather"));
  parser.push(delta("call-a", '{"q":"x"}'));
  parser.push(delta("call-b", '{"city":"Par'));
  assert.deepEqual(calls(parser.push(done("call-a", '{"q":"x"}'))), [{ id: "call-a", name: "lookup", arguments: '{"q":"x"}' }]);
  assert.deepEqual(calls(parser.push(done("call-b", '{"city":"Paris"}'))), [{ id: "call-b", name: "weather", arguments: '{"city":"Paris"}' }]);
  assert.deepEqual(calls([...parser.push(COMPLETED), ...parser.finish()]), []);
  assert.equal(parser.completed, true);
});

test("hidden: a finished message item leaves streaming tool calls alone", () => {
  const parser = new OpenCodeStreamParser("responses");
  parser.push(added("call-a", "lookup"));
  parser.push(delta("call-a", '{"q":"x"}'));
  const message = parser.push('event: response.output_item.done\ndata: {"item":{"type":"message","id":"msg-1","content":[{"type":"output_text","text":"hi"}]}}\n\n');
  assert.deepEqual(calls(message), []);
  assert.deepEqual(calls(parser.push(COMPLETED)), [{ id: "call-a", name: "lookup", arguments: '{"q":"x"}' }]);
});

test("hidden: an incomplete sibling stays pending and is emitted once complete", () => {
  const parser = new OpenCodeStreamParser("responses");
  parser.push(added("call-a", "lookup"));
  parser.push(added("call-b", "weather"));
  parser.push(delta("call-a", '{"q":"x"}'));
  parser.push(delta("call-b", '{"city":"Par'));
  assert.deepEqual(calls(parser.push(done("call-a", '{"q":"x"}'))), [{ id: "call-a", name: "lookup", arguments: '{"q":"x"}' }]);
  parser.push(delta("call-b", 'is"}'));
  assert.deepEqual(calls([...parser.push(COMPLETED), ...parser.finish()]), [{ id: "call-b", name: "weather", arguments: '{"city":"Paris"}' }]);
});

test("hidden: chat tool deltas without an index are joined by tool id", () => {
  const parser = new OpenCodeStreamParser("chat-completions");
  parser.push('data: {"choices":[{"delta":{"tool_calls":[{"id":"call-a","function":{"name":"lookup","arguments":"{\\"q\\":"}}]}}]}\n\n');
  parser.push('data: {"choices":[{"delta":{"tool_calls":[{"id":"call-a","function":{"arguments":"\\"x\\"}"}}]}}]}\n\n');
  const events = parser.push('data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n');
  assert.deepEqual(calls(events), [{ id: "call-a", name: "lookup", arguments: '{"q":"x"}' }]);
});

test("hidden: arguments cut off at the end of the stream still fail", () => {
  const parser = new OpenCodeStreamParser("responses");
  parser.push(added("call-b", "weather"));
  parser.push(delta("call-b", '{"city":"Par'));
  assert.throws(() => { parser.push(COMPLETED); parser.finish(); }, /incomplete arguments for tool weather/);
});

function responseEvent(parser: OpenCodeStreamParser, type: string, payload: Record<string, unknown>): ReturnType<OpenCodeStreamParser["push"]> {
  return parser.push(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
}

test("keeps parallel chat calls intact when later deltas omit their indexes", () => {
  const parser = new OpenCodeStreamParser("chat-completions");
  const chat = (calls: Record<string, unknown>[]) => parser.push(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: calls } }] })}\n\n`);
  chat([
    { index: 0, id: "call-a", function: { name: "read", arguments: '{"path":' } },
    { index: 1, id: "call-b", function: { name: "read", arguments: '{"path":' } },
  ]);
  chat([{ id: "call-b", function: { arguments: '"b"}' } }]);
  chat([{ id: "call-a", function: { arguments: '"a"' } }]);
  chat([{ index: 0, function: { arguments: "}" } }]);
  assert.deepEqual(parser.push('data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n')[0].toolCalls, [
    { id: "call-a", name: "read", arguments: '{"path":"a"}' },
    { id: "call-b", name: "read", arguments: '{"path":"b"}' },
  ]);
  assert.deepEqual(parser.finish(), []);
});

test("joins parallel Responses item IDs to the call IDs required for tool results", () => {
  const parser = new OpenCodeStreamParser("responses");
  for (const [index, suffix] of ["a", "b"].entries()) {
    responseEvent(parser, "response.output_item.added", { output_index: index, item: {
      type: "function_call", id: `fc-${suffix}`, call_id: `call-${suffix}`, name: "read", arguments: "",
    } });
  }
  responseEvent(parser, "response.function_call_arguments.delta", { item_id: "fc-a", output_index: 0, delta: '{"path":"a"}' });
  responseEvent(parser, "response.function_call_arguments.delta", { item_id: "fc-b", output_index: 1, delta: '{"path":' });
  assert.deepEqual(responseEvent(parser, "response.function_call_arguments.done", { item_id: "fc-a", output_index: 0, arguments: '{"path":"a"}' }), [
    { toolCalls: [{ id: "call-a", name: "read", arguments: '{"path":"a"}' }] },
  ]);
  responseEvent(parser, "response.output_item.done", { output_index: 0, item: {
    type: "function_call", id: "fc-a", call_id: "call-a", name: "read", arguments: '{"path":"a"}',
  } });
  assert.deepEqual(responseEvent(parser, "response.function_call_arguments.done", { item_id: "fc-a", name: "read", arguments: '{"path":"a"}' }), []);
  assert.deepEqual(responseEvent(parser, "response.function_call_arguments.delta", { item_id: "fc-a", name: "read", delta: '{"path":"a"}' }), []);
  responseEvent(parser, "response.function_call_arguments.delta", { item_id: "fc-b", output_index: 1, delta: '"b"}' });
  assert.deepEqual(responseEvent(parser, "response.function_call_arguments.done", { item_id: "fc-b", output_index: 1, arguments: '{"path":"b"}' }), [
    { toolCalls: [{ id: "call-b", name: "read", arguments: '{"path":"b"}' }] },
  ]);
  assert.deepEqual(responseEvent(parser, "response.completed", { response: { status: "completed" } }), [{ finishReason: "stop", done: true }]);
  assert.deepEqual(parser.finish(), []);
});

test("uses numeric output indexes to route Responses deltas when IDs are omitted", () => {
  const parser = new OpenCodeStreamParser("responses");
  for (const [index, suffix] of ["a", "b"].entries()) {
    responseEvent(parser, "response.output_item.added", { output_index: index, item: {
      type: "function_call", id: `fc-${suffix}`, call_id: `call-${suffix}`, name: "read",
    } });
  }
  responseEvent(parser, "response.function_call_arguments.delta", { output_index: 1, delta: '{"path":"b"}' });
  responseEvent(parser, "response.function_call_arguments.delta", { output_index: 0, delta: '{"path":"a"}' });
  assert.deepEqual(responseEvent(parser, "response.completed", { response: { status: "completed" } })[0].toolCalls, [
    { id: "call-a", name: "read", arguments: '{"path":"a"}' },
    { id: "call-b", name: "read", arguments: '{"path":"b"}' },
  ]);
});

