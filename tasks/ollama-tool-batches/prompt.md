When an Ollama Cloud model returns several tool calls at once and one of them has a name we never offered, Copilot still runs the calls before it and then the response dies with "a tool name that was not advertised for this request". Either the whole batch is fine or nothing from that event should go out: check all calls in an event first, and if one is bad, throw before reporting anything from it, text and thinking included.

Most of these bad names are only formatting. Repair them in `declaredToolName`, but only when the result is exactly one of the offered names:

- whitespace around the name
- a `functions.` prefix, e.g. `functions.read_file`
- both of those together, and combined with the Harmony channel suffix we already strip for GPT-OSS

A name that is offered as is always wins over a repaired one. No other fixes: different case, other prefixes or near misses stay errors. The error should keep saying the name was not advertised, and must not contain the rejected name.

Also, whenever a request has tools, start it with a short system message telling the model to only call tools listed for this request, by their exact names. Required tool mode keeps its existing instruction as well.
