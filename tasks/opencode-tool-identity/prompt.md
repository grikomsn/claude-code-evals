Agent turns break when a model calls several tools in parallel: the turn aborts with `OpenCode stream ended with incomplete arguments for tool weather` although the rest of the arguments were still on their way, or a tool runs with another call's arguments. The gateway interleaves the events, e.g. A delta, B delta, A done, B delta, B done.

What should happen in the stream parser (`src/transport/sse.ts`) for the Responses API:

- events refer to a call by `call_id`, by item id (`item_id`, or `id` on the item itself), by numeric `output_index`, or by a mix of those. Whatever an event uses, it has to land on the right call, and the emitted call always carries its `call_id`
- when one call completes, only that call is emitted, with its full arguments, right away
- calls still streaming stay pending, are emitted when they complete, and are never emitted twice, also when late or duplicate events arrive for a finished call
- a finished `message` item doesn't emit or fail calls that are still streaming, even if their arguments so far happen to be valid JSON
- whatever is still pending when the response completes is emitted then; a stream that really ends with incomplete arguments still fails with the error above

Same kind of problem on Chat Completions: some gateways leave out `index` on tool call deltas and only repeat the tool `id`, or send both at first and only one of them later. Those have to end up as one call per id, in the original order.
