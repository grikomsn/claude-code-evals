One bad row in pi's saved model catalog (`models-store.json`) takes down the whole extension. Pi validates every model we register and throws if `api` or `baseUrl` is unusable, so loading fails at startup. If it gets past that, the cache-only refresh (`allowNetwork: false`) hands the same stored rows back to pi and fails there too.

Drop the bad rows and keep the good ones, in both places. A stored row is only usable if:

- `id` and `baseUrl` are non-empty strings (whitespace only counts as empty)
- `api` is either missing/null, in which case the provider's own `api` applies, or a non-empty string
- it's a chat model: `type` is missing or `"chat"`

Also, a `models-store.json` that starts with a byte-order mark should load. Pi reads those fine, we treat the file as broken and end up with no models.

Some existing refresh tests use stored rows without a `baseUrl`. Those rows aren't valid, so update the fixtures.
