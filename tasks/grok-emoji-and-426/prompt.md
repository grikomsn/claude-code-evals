Two causes of failed Grok requests:

1. **Broken emoji.** VS Code sometimes splits text between the two halves of an emoji, so one part ends with `\uD83D` and the next starts with `\uDFE2`. We join parts with a newline, which leaves two broken halves, and xAI rejects the request. When parts split a pair like that, join them without the newline so the emoji survives. Parts that aren't split keep the newline. This applies to text, to tool results including nested ones, and to `messageToText`, for both Chat Completions and Responses. Any half that still has no partner must be replaced with U+FFFD anywhere in the request, including inside tool call arguments (nested values too) and tool schemas. Don't change anything else about the JSON.

2. **HTTP 426.** With OAuth the proxy now refuses our `x-grok-client-version` of `1.0.3` and wants at least `1.0.13`. The current stable Grok CLI is `1.0.46`, use that.
