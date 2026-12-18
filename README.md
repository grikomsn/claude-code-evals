# claude-code-evals

Which model should you run Claude Code on? This repo answers that for one person's work. It replays bug fixes and features I already merged, through the real `claude` command, and changes only the model. Hidden tests decide pass or fail.

It is not a general benchmark: 15 tasks, all TypeScript, all from my own public repos. The method is meant to be copied with your own.

## How it works

1. **Take a merged fix.** The harness exports the commit before it into a fresh repo with a single commit, so the answer isn't in the git history.
2. **Ask for it.** Each model gets the same prompt, effort, tools and time limit in Claude Code, unattended, in a sandbox without network access.
3. **Score it.** The result is copied to a clean tree. The fix's own tests and some hidden ones are put on top. A run passes when the type check passes, the deciding tests pass, and nothing that works with the real fix is broken.
4. **Compare.** Models are ranked by pass rate, then by cost per solved task if the difference could be chance. The rule was written down before the full run. It's in [AGENTS.md](AGENTS.md).

Before any model runs, every task must fail on the old code and pass with the real fix.

## Results

Full run on 2026-12-18, Claude Code 2.1.351, high effort, models on [ai&](https://aiand.com):

| Model | Passed | Cost per solved task | Median time |
|---|---|---|---|
| DeepSeek V4.1 Flash | 43/45 (96%) | $0.038 | 1.0 min |
| GLM-5.3-Flash | 40/45 (89%) | $0.065 | 2.2 min |
| DeepSeek V4 Pro | 39/45 (87%) | $0.68 | 4.0 min |
| Claude Opus 5.5 (reference) | 30/30 | Claude plan | 2.1 min |

**DeepSeek V4.1 Flash wins** under the rule set beforehand. It has the best pass rate. Its lead over GLM-5.3-Flash could be chance (90% interval −4 to +20 points), so cost decides, and Flash is cheaper and faster. Its lead over DeepSeek V4 Pro is clearer (+2 to +18 points), but one borderline run going the other way would blur it too.

Four checks in three tasks were corrected after the run, because they rejected reasonable solutions. The corrected tests were applied to every run. Before that the scores were 42, 37 and 34 of 45, and 28 of 30 for Opus. The order was the same.

[`data/full.json`](data/full.json) holds every run: result, failed tests, tokens, cost and time.

### Pilot

Before the full run, six models each ran three small tasks once (2026-12-17). Every run passed, so the pilot ranks nothing, but it does show cost. Kimi K3.1 Pro, GLM-5.3 and GLM-5.3-Flash on Inco ran only here.

| Model | Passed | Cost per solved task | Median time |
|---|---|---|---|
| DeepSeek V4.1 Flash | 3/3 | $0.032 | 1.2 min |
| GLM-5.3-Flash | 3/3 | $0.048 | 2.4 min |
| GLM-5.3-Flash on Inco | 3/3 | $0.11 | 1.3 min |
| Kimi K3.1 Pro | 3/3 | $0.46 | 1.9 min |
| GLM-5.3 | 3/3 | $0.59 | 2.0 min |
| Claude Opus 5.5 (reference) | 3/3 | Claude plan | 2.0 min |

[`data/pilot.json`](data/pilot.json) holds these runs, rescored with the current tests.

## Run it

You need macOS on Apple silicon (runs rely on APFS clones and `sandbox-exec`), Claude Code, Python 3, Node, Bun and `git`. The harness has no Python dependencies.

```shell
cp local.example.json local.json   # your folders to keep out of reach
python3 evals.py prepare           # clones the source repos, installs dependencies
python3 evals.py validate          # fails on the old code, passes with the fix
python3 evals.py probe             # proves the sandbox holds, spends no tokens
python3 evals.py run --name mine --tasks pi-corrupt-catalog --budget 2
python3 evals.py stats mine
```

Each provider needs an API key in `~/.config/PROVIDER/api-key` and a Claude Code settings file at `~/.claude/settings.PROVIDER.json`. [`settings.example.json`](settings.example.json) shows one for ai&. Keep its SessionStart hook: without it, a nested `claude` sends your claude.ai token to the provider. The Opus entry uses your normal Claude login.

The models to compare are in [`entries.json`](entries.json).

### Safety

Models run without anyone watching. `probe` drives the real `claude` with a scripted fake model that tries to read keys, write outside its folder, reach the network and talk to other apps. `run` refuses to start until that probe is clean for your Claude Code version. The probe covers the paths it knows about, so add your own to `local.json`.

`results/` contains full transcripts with local paths. It's ignored by git, so keep it that way and share `data/` instead.

## Add a task

Make `tasks/NAME/` with:

- `prompt.md`: what you would really type. It has to describe everything the tests check.
- `task.json`: the repo, the fix commit, and the commands for setup, type check and tests.
- `hidden/`: extra tests, laid out like the source repo.

Then run `prepare` and `validate`. Try one model that isn't in the comparison before the real run. That's how three unfair tests here were found early.

## Known limits

- The fixes are public, so a model may have seen them in training.
- Tests can be unfair. Every failure was reviewed, and a test that rejects a reasonable solution is corrected for all models. Only failures were reviewed that way, so corrections can only raise scores. They are noted in the task's `task.json`.
- The harness, prompts and hidden tests were written with Claude Code on Opus 5.5, which also reviewed the failures. Opus is the reference here, and its score may benefit from that.
- Three models are near the ceiling, so these tasks can't tell them apart well. Harder tasks would.
- Three runs per model and task, two for Opus. Small differences mean nothing, so check the intervals in `data/`.

## Licence

[MIT](LICENSE). The task prompts, tests and source repos are mine and MIT too.
