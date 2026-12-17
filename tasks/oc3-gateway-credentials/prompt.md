A few bugs in how oc3 handles OpenCode's gateways:

1. Models from the org's Console config can have the same provider ids as the gateway's own (`opencode`, `opencode-go`), and we then send them the gateway API key instead of the Console session. Record where a model came from: add an optional `source: "console" | "gateway"` to `Oc3Model`, set it wherever we build models, and treat a missing value as `console`. Only gateway models use the gateway key (or `public`). `credentialErrorHint` should follow the same split, so a Console model says to run `oc3 login` and a gateway model mentions `oc3 keys --set`.

2. `chat_template_args` for thinking models like `kimi-k2-thinking` never reaches the upstream. We add it to the Responses body and it gets lost when that's converted to a chat request. It has to be in the chat request we send, both normally and when the web search bridge is used.

3. `refreshModels` swallows a Console failure as long as any other catalog loads. Have it return `{ models, errors }`, never throw for a failed catalog, and show the errors in the CLI and the TUI.

4. `fetchGatewayUsage` ignores `OC3_GO_BASE_URL`. The rest of `src/zen.ts` respects it.
