`gemini-4-argon-contributor` on OpenCode Go returns an HTML 404. Two things are wrong: without model metadata we don't recognise Gemini as a Google model on Go, and even with the right SDK the generic `/zen/go/v1` base has no Google route.

Fix the routing in `src/endpoint.ts`:

- `gemini-*` models use Google on both gateways (metadata from models.dev still wins over guessing by name)
- the generic bases `https://opencode.ai/zen/v1`, `/zen/go/v1`, `/inference/v1` and `/inference/go/v1`, with or without a trailing slash, resolve to the protocol's own route before the SDK adds its path. For Console that's `https://opencode.ai/inference/openai/v1` for both OpenAI APIs, `https://opencode.ai/inference/anthropic` for Anthropic (its SDK adds `/v1/messages`) and `https://opencode.ai/inference/google/v1beta` for Google. Go is the same with `/inference/go/`.
- custom hosts and bases that already name a protocol stay as they are
- `qwen3.8-max`, also spelled `qwen-3.8-max`, uses Anthropic Messages on Go and Chat Completions on Console. Today it's Chat Completions on both.

Separately, sessions are always stored in `~/.pi/agent`, even when pi runs with `PI_CODING_AGENT_DIR` set. Use that directory when it's set, read at the time we load or save so it can change.

Update tests that pin the old routing.
