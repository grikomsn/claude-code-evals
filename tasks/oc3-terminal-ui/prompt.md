Some work on the terminal UI (`src/tui.ts`):

**Gateway keys.** The trigger key ends up in the field: pressing `z` to edit the Zen key puts a "z" in front of what I paste, same with `g`, and with `/` for the model filter. Fix that, and rework the editing a bit. Use one always visible input with a label saying which key is being edited. `tab` switches between Zen and Go, Enter saves, Esc cancels without saving. Show stored keys masked as the first four and last four characters, e.g. `sk-t…5678`, `••••••` if it's 8 characters or less, or `not set`. The view should show `zen: sk-t…5678` and `go: …` in that form, and the status after saving reads `Zen key saved (sk-t…5678)` or `Go key saved (…)`.

**Model filter.** Make it fuzzy: a model matches if the typed letters appear in order, ignoring case, in its id, name, display name, endpoint or provider label, so `gpt5` finds GPT-5. Best matches first: exact, then prefix, then a match at the start of a word, then scattered letters. Ties, and an empty filter, keep the grouped order from `sortModelsByGroup`. This is `filterModels`.

**Context sizes.** Show them short: `400k`, `1.2M`, and plain below 1000. One decimal at most, none when it's zero.
