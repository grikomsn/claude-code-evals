MiniMax M3 on Ollama Cloud fails as soon as it calls a tool: `Ollama Cloud returned ambiguous unkeyed tool call fragments`. It streams one tool call over several events, and none of the fragments carry an `id` or `function.index`. We reject every such anonymous fragment after the first event.

Change the accumulator in `src/tools/tool-call-state.ts` so it puts fragments together when there is only one possible reading, and keeps failing when it would have to guess. "Keyed" means the fragment or call has an id and/or an index:

- A single anonymous fragment in an event continues the pending anonymous call if there is exactly one, also when keyed calls are pending next to it or the same event updates those. The order of fragments within an event must not matter.
- Several anonymous fragments in one event while calls are already pending are ambiguous. So is an anonymous fragment when only keyed calls are pending. In the first event, anonymous fragments still each start their own call.
- A keyed fragment never continues an anonymous call. If the anonymous call is the only one pending, a keyed fragment that matches nothing starts a second, separate call. If any other call is pending besides the anonymous one, a keyed fragment that matches nothing is ambiguous. That includes two new keyed fragments arriving in one event after an anonymous call.
- A call known only by id can later get its index, and the other way round, when exactly one call pending from before this event fits. Two such upgrades in one event are fine if each has its own match. If the same event also brings a keyed fragment that doesn't match any earlier call, or two fragments would go to the same call that way, it's ambiguous. Calls created in the same event are never merged with each other.

Ambiguous streams keep reporting an error from `finish()` with no calls, using the existing "ambiguous" messages.
