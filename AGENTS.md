# claude-code-evals

Replays merged fixes from the maintainer's own repos through the real `claude` command, changing only the model, and lets hidden tests decide pass or fail. `README.md` explains it to people; this file is for agents working on it.

If `CLAUDE.local.md` exists, read it too. It holds rules for this machine that must not be published.

## Question to answer

Which model should be the long-term default for running Claude Code on ai& or Inco?

Rule, fixed before the full run so results cannot shape it:

1. Candidates are DeepSeek V4.1 Flash, DeepSeek V4 Pro and GLM-5.3-Flash. Rank them by pass rate over all runs.
2. A lead only counts if a paired bootstrap over tasks (90% interval) excludes zero. Candidates that cannot be told apart from the best one are compared by cost per solved task, then time. Say so when that happens.
3. Opus 5.5 is the reference ceiling, not a candidate.

## Entries

| Entry | ai& id | Repeats |
|---|---|---|
| DeepSeek V4.1 Flash | `deepseek-ai/deepseek-v4.1-flash-1214` | 3 |
| DeepSeek V4 Pro | `deepseek-ai/deepseek-v4-pro-0813` | 3 |
| GLM-5.3-Flash | `zai-org/glm-5.3-flash` | 3 |
| Opus 5.5 | plain `claude` on the claude.ai login | 2 |
| DeepSeek V4.1 Flash 1017 | `deepseek-ai/deepseek-v4.1-flash-1017` | 1, only to find unfair tasks |

Pilot only (under `pilot` in `entries.json`, results in `data/pilot.json`): GLM-5.3 and Kimi K3.1 Pro on ai&, GLM-5.3-Flash on Inco. All passed the three pilot tasks; per solved task Kimi cost 15 times and GLM-5.3 19 times what DeepSeek V4.1 Flash cost.

Model ids take the `[1m]` suffix in Claude Code. Catalogues with prices: `GET /v1/models` on each provider. `python3 evals.py prices` copies both into `prices.json`.

## Known facts (checked 2026-12-17, Claude Code 2.1.351)

- `total_cost_usd` is wrong for these models: one Inco DeepSeek run reported $0.092, list prices give about $0.010. Compute cost from `modelUsage` token counts and a price table with sources. Do not rely on `--max-budget-usd`; it probably uses the same figure.
- ai& bills exactly what its price list says: one DeepSeek run was $0.02621184 both in its request log (`GET /logs`) and in our computation. Check with `python3 evals.py billing NAME`.
- ai& returns reasoning as a `thinking` block only when the request sets `thinking` (its docs). If a model puts its whole answer in the reasoning, that turn comes back as plain `text`. Claude Code does set `thinking: adaptive` for these models, so the earlier one-request test that showed GLM reasoning as `text` may not match real sessions. The pilot runs GLM-5.3-Flash on both providers to check.
- Claude Code caps output at 32,000 tokens per response for models it does not recognise, and 128,000 for Opus 5.5.
- An earlier trial (five ai& models, one small task, one run each) had only Kimi and DeepSeek Flash pass everything. Too small to rank them.

## Method

- **Task:** a merged fix that came with tests. Export the parent commit with `git archive` into a fresh repo with one commit, so the fix is not in git history. Dependencies may be APFS-cloned from the source checkout.
- **Prompt:** what the maintainer would normally type. It must describe the symptom and expected behaviour well enough for the hidden tests to be fair, without giving away the solution, the hidden tests or the PR.
- **Validate every task before any model runs:** hidden tests fail on the parent commit and pass with the real fix.
- **Work directory:** runs happen under `~/.cache/ccr/<random>/`, not in this project. Claude Code loads AGENTS.md from parent folders, and this one describes the eval.
- **Run:** `claude -p --output-format stream-json --verbose --no-session-persistence --strict-mcp-config` with the normal profile. Generate one overlay per entry from `~/.claude/settings.{aiand,inco}.json`, pointing all four `ANTHROPIC_DEFAULT_*_MODEL` slots at the entry's model. Same effort, time limit, Claude Code version and tool access for every entry, Opus included (no WebSearch, no connectors). Interleave entries in random order.
- **Score after the model exits:** copy the hidden tests over the result, run them, then type checks. Record whether the model edited or deleted existing tests.
- **Separate infrastructure failures** (429, 5xx, provider timeouts) from model failures. Retry once and report the counts.
- **Record per run:** pass/fail, tokens by type, computed cost, wall time, turns, tool errors, Claude Code version, diff, transcript.
- **Review:** passing diffs are compared with entry names hidden.
- **Harness:** `evals.py` (commands at the top of the file), `probe.py` (confinement), `runner.py` (runs, scoring, reports). `run` refuses to start without a clean probe for the installed Claude Code version. Probe again after any change to `overlay()`.
- **Lessons from the pilot (2026-12-17):** every entry passed all three tasks, so tasks this size cannot separate the models. Before a full run, score at least one independent solution as well as the real fix: validation with only the real fix missed two scorer faults that wrongly failed correct runs.
- **Lessons from the full run (2026-12-18):** four checks in three tasks still rejected reasonable solutions after validation and one calibration model. If independent solutions fail the same test in the same way, suspect the prompt first. Type check hidden tests only against what the prompt specifies. Hitting Claude Code's output limit is a model failure, not an infrastructure one. Nine tasks were solved by every run, so harder tasks are needed to separate Flash, GLM and Opus. Provider totals matched computed cost within 0.7% per model.

## Result (2026-12-18)

DeepSeek V4.1 Flash wins under the rule: 43/45, against 40/45 for GLM-5.3-Flash (not separable, so cost decides) and 39/45 for DeepSeek V4 Pro. Opus 5.5: 30/30. Scores before the corrections: 42, 37, 34 and 28. See `README.md` and `data/full.json`.

## Files

| Path | What |
|---|---|
| `evals.py`, `runner.py`, `probe.py` | the harness, standard library only |
| `entries.json`, `prices.json` | line-up, and list prices with their sources |
| `tasks/NAME/` | `prompt.md`, `task.json`, `hidden/` tests |
| `data/NAME.json` | the only result file meant to be published, written by `evals.py export` |
| `www/` | the website, which reads `data/` and nothing else from the harness |
| `local.json` | this machine's paths and excluded names (ignored; see `local.example.json`) |
| `results/`, `work/` | transcripts, diffs, scratch copies (ignored) |

Do not edit `tasks/`, `entries.json` or `data/` by hand while a bench is running: it reads them live.

## Safety

- Models run unattended, so confine them: Claude Code's sandbox, or something stronger if it falls short. Runs must not write outside their work directory, read the source checkouts or credential files, or use the network apart from the model API. Prove it with `evals.py probe` before the first real task.
- Keep the SessionStart hook of the provider settings files. Without it a nested `claude` sends the claude.ai token to the provider.
- Never print, copy or commit the keys in `~/.config/{aiand,inco}/api-key`.
- Check each exported tree for credentials before a model sees it. Never copy untracked files such as `.env` from a source repo.
- Source repos are read-only: no checkouts, branches, worktrees, stashes or installs there.
- Private tasks stay in ignored `tasks/private/`.
- Transcripts contain local paths and whatever the profile loads. Never publish `results/`; publish `data/`.
