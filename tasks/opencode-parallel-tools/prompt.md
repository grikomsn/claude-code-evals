Chat turns sometimes abort when a model calls several tools in parallel. With models on the Responses API the turn dies halfway with `OpenCode stream ended with incomplete arguments for tool weather`, although the stream was fine and the rest of the arguments were still on their way. The gateway interleaves events, e.g. A delta, B delta, A done, B delta, B done.

Expected in the stream parser (`src/transport/sse.ts`):

- when one tool call completes, only that call is emitted, with its full arguments, right away
- calls that are still streaming stay pending, get emitted when they complete, and are never emitted twice
- a finished message item (`response.output_item.done` with a `message` item) doesn't emit or fail tool calls that are still streaming, even if their arguments so far happen to be valid JSON
- anything still pending when the response completes is emitted then
- a stream that really ends with incomplete arguments still fails with the error above

Related: on Chat Completions some gateways leave out `index` on tool call deltas and only repeat the tool `id`. Today those turn into broken fragments. They should end up as one call per id.
