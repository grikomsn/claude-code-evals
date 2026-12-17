Long agent sessions on Inco models in Copilot Chat die with a raw context window error. Copilot is supposed to compact the conversation before that happens, but it relies on our token counts (`provideTokenCount`) and those come out far too low for some messages:

- thinking parts count as nothing, whether the value is one string or an array of segments
- images count as a handful of tokens, both when attached directly and when a tool returns them
- text data parts (`text/*` mime types) returned by a tool count as a placeholder instead of their content

Fix the counts. We only need an estimate: keep roughly 4 characters per token for text, and treat an image as roughly 1,000 tokens regardless of file size. Other binary data can stay negligible.

Also, when the service does reject a request because the context is full, the error should tell people what to do: run `/compact` in Copilot Chat, reduce attachments or tool output, or start a new chat. Keep the original message in the text and the original error as `cause`. The wording varies by model, I've seen:

- `invalid params, context window exceeds limit`
- `context_length_exceeded`
- `maximum context length is 128000 tokens`
- `prompt is too long: 150000 tokens`
- `too many input tokens`

Other failures (bad key, quota, `max_tokens` over the output limit, network errors) must stay as they are.
