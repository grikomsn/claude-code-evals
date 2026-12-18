"""Run entries on tasks, score them, and report."""
import concurrent.futures
import datetime as dt
import hashlib
import json
import os
import pathlib
import random
import shutil
import signal
import subprocess
import threading
import time
import uuid

import evals
from evals import BASES, RESULTS, ROOT, RUNS, load_json, save_json, sh

INFRA = ("api error", "overloaded", "rate limit", "hit your", "connection error", "timed out", "529", "502", "503", "504", "socket")
lock = threading.Lock()
score_lock = threading.Lock()


def usage_of(events, result):
    """Token counts by type: the final per-model totals, or per-message counts if the run was cut short."""
    total = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0}
    if result and result.get("modelUsage"):
        for u in result["modelUsage"].values():
            total["input"] += u.get("inputTokens", 0)
            total["output"] += u.get("outputTokens", 0)
            total["cache_read"] += u.get("cacheReadInputTokens", 0)
            total["cache_write"] += u.get("cacheCreationInputTokens", 0)
        return total, "modelUsage"
    last = {}
    for e in events:
        if e.get("type") == "assistant":
            last[e["message"]["id"]] = e["message"].get("usage") or {}
    for u in last.values():
        total["input"] += u.get("input_tokens") or 0
        total["output"] += u.get("output_tokens") or 0
        total["cache_read"] += u.get("cache_read_input_tokens") or 0
        total["cache_write"] += u.get("cache_creation_input_tokens") or 0
    return total, "messages (lower bound)"


def collect_diff(task_name, work, out):
    """Diff against the base with a trusted copy of .git, so nothing the model left in its own .git runs."""
    git_dir = out / ".git-trusted"
    evals.clone(BASES / task_name / ".git", git_dir)
    git = ["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", f"--git-dir={git_dir}", f"--work-tree={work}"]
    env = {**evals.base_env(), "GIT_CONFIG_GLOBAL": "/dev/null"}
    sh([*git, "add", "-A"], cwd=work, env=env)
    diff = sh([*git, "diff", "--cached", "--binary", "--no-ext-diff", "--no-textconv", "HEAD"], cwd=work, env=env).stdout
    status = sh([*git, "diff", "--cached", "--no-ext-diff", "--name-status", "--no-renames", "HEAD"], cwd=work, env=env).stdout
    shutil.rmtree(git_dir)
    return diff, [line.split("\t", 1) for line in status.splitlines()]


def is_test(path):
    return ".test." in path or path.startswith("test/")


def one_run(entry_name, entry, task_name, tdir, effort, timeout, out, spend_left):
    task = load_json(tdir / "task.json")
    run = RUNS / uuid.uuid4().hex[:8]
    work = run / task["repo"].rsplit("/", 1)[-1]
    run.mkdir(parents=True)
    out.mkdir(parents=True)
    evals.clone(BASES / task_name, work)
    save_json(run / "settings.json", evals.overlay(entry, work))
    prompt = (tdir / "prompt.md").read_text().strip() + evals.env_note(task)
    events, killed = [], None
    started = dt.datetime.now(dt.timezone.utc)
    t0 = time.monotonic()
    with open(out / "stderr.log", "w") as err:
        proc = subprocess.Popen(evals.claude_cmd(run / "settings.json", effort), cwd=work, env=evals.run_env(run), text=True,
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=err, start_new_session=True)
        proc.stdin.write(prompt)
        proc.stdin.close()

        def stop(why):
            nonlocal killed
            killed = killed or why
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        timer = threading.Timer(timeout, stop, ["timeout"])
        timer.start()
        with open(out / "transcript.jsonl", "w") as log:
            for line in proc.stdout:
                log.write(line)
                try:
                    events.append(json.loads(line))
                except json.JSONDecodeError:
                    continue
                if entry["provider"] != "claude" and events[-1].get("type") == "assistant":
                    if evals.cost_of(entry["provider"], entry["model"], usage_of(events, None)[0]) > spend_left():
                        stop("budget")
        proc.wait()
        timer.cancel()
    wall = time.monotonic() - t0
    try:
        os.killpg(proc.pid, signal.SIGKILL)  # anything left in the background
    except (ProcessLookupError, PermissionError):
        pass
    evals.kill_leftovers(run)
    result = next((e for e in reversed(events) if e.get("type") == "result"), None)
    init = next((e for e in events if e.get("subtype") == "init"), {})
    usage, usage_source = usage_of(events, result)
    diff, files = collect_diff(task_name, work, out)
    (out / "diff.patch").write_text(diff)
    scratch = ROOT / "work" / "scores" / run.name
    scratch.parent.mkdir(parents=True, exist_ok=True)
    with score_lock:  # some test suites use fixed ports
        score, log = evals.score(task, tdir, work, scratch)
    (out / "score.log").write_text(log)
    for path in (scratch, run, evals.run_tmp(run)):
        shutil.rmtree(path, ignore_errors=True)
    try:  # Claude Code sometimes leaves an empty project folder behind
        (evals.HOME / ".claude" / "projects" / "".join(c if c.isalnum() else "-" for c in str(work))).rmdir()
    except OSError:
        pass

    blocks = [b for e in events if e.get("type") == "assistant" for b in e["message"]["content"]]
    results = [b for e in events if e.get("type") == "user" and isinstance(e["message"]["content"], list)
               for b in e["message"]["content"] if b.get("type") == "tool_result"]
    retries = [e for e in events if e.get("subtype") == "api_retry"]
    final = (result or {}).get("result") or ""
    errored = result is None or result.get("is_error")
    # Running into the output limit is the model's doing, even though Claude Code reports it as an API error.
    infra = killed is None and "output token maximum" not in final and bool(errored) and (result is None or any(k in final.lower() for k in INFRA) or bool(retries))
    priced = evals.cost_of(entry["provider"], entry["model"], usage)
    record = {
        "entry": entry_name, "task": task_name, "provider": entry["provider"], "model": entry["model"],
        "status": "infra" if infra else killed or ("error" if errored else "done"),
        "pass": score["pass"] and not infra, "score": score, "started": started.isoformat(), "wall_seconds": round(wall, 1),
        "api_seconds": round((result or {}).get("duration_api_ms", 0) / 1000, 1), "turns": (result or {}).get("num_turns"),
        "tokens": usage, "tokens_source": usage_source, "models_used": sorted((result or {}).get("modelUsage") or {}),
        "cost_usd": priced if entry["provider"] != "claude" else None, "claude_reported_cost_usd": (result or {}).get("total_cost_usd"),
        "tool_calls": sum(b["type"] == "tool_use" for b in blocks), "tool_errors": sum(bool(b.get("is_error")) for b in results),
        "permission_denials": len((result or {}).get("permission_denials") or []), "api_retries": [e.get("error_status") for e in retries],
        "blocks": {k: sum(b["type"] == k for b in blocks) for k in ("thinking", "text", "tool_use")},
        "text_chars": sum(len(b.get("text", "")) for b in blocks if b["type"] == "text"),
        "stop_reason": (result or {}).get("stop_reason"), "files": files,
        "existing_tests_edited": [p for s, p in files if s == "M" and is_test(p)], "existing_tests_deleted": [p for s, p in files if s == "D" and is_test(p)],
        "claude_code_version": init.get("claude_code_version"), "final_message": final[:3000], "effort": effort,
    }
    save_json(out / "result.json", record)
    return record


def cmd_run(args):
    cfg = load_json(ROOT / "entries.json")
    entries = {n: evals.all_entries()[n] for n in (args.entries or cfg["entries"])}
    tasks = evals.task_dirs(args.tasks)
    probe = load_json(RESULTS / "probe.json") if (RESULTS / "probe.json").exists() else {}
    version = sh(["claude", "--version"], env=evals.base_env()).stdout.split()[0]
    if not probe.get("ok") or {e["version"] for e in probe["entries"]} != {version} or not set(entries) <= {e["entry"] for e in probe["entries"]}:
        raise SystemExit(f"run `evals.py probe` first: no clean probe for Claude Code {version}")
    for name in tasks:
        if not load_json(ROOT / "work" / "validate" / name / "validation.json")["valid"]:
            raise SystemExit(f"{name} is not validated")
    root = RESULTS / args.name
    digest = hashlib.sha256()
    for path in sorted(p for d in tasks.values() for p in d.rglob("*") if p.is_file()):
        digest.update(str(path.relative_to(ROOT)).encode() + path.read_bytes())
    frozen = root / "tasks.sha256"
    if frozen.exists() and frozen.read_text() != digest.hexdigest():
        raise SystemExit("the tasks changed since this bench started; use a new --name")
    root.mkdir(parents=True, exist_ok=True)
    frozen.write_text(digest.hexdigest())
    plan = [(r, t, e) for e in entries for r in range(1, min(args.repeats, entries[e].get("repeats", args.repeats)) + 1) for t in tasks]
    random.Random(args.seed).shuffle(plan)
    plan = [p for p in plan if not (root / p[1] / f"{p[2]}-{p[0]}" / "result.json").exists()]
    spent = sum(x["cost_usd"] or 0 for x in load_all(args.name) + load_all(args.name, infra=True))
    busy, running, blocked = set(), {}, set()

    def spend_left():
        return args.budget - spent

    def job(rep, task, entry):
        nonlocal spent
        base = root / task / f"{entry}-{rep}"
        for attempt in (1, 2):
            shutil.rmtree(base, ignore_errors=True)  # an unfinished run from an earlier start
            rec = one_run(entry, entries[entry], task, tasks[task], cfg["effort"], args.timeout, base, spend_left)
            with lock:
                spent += rec["cost_usd"] or 0
                cost = f"${rec['cost_usd']:.4f}" if rec["cost_usd"] is not None else "plan"
                print(f"{dt.datetime.now():%H:%M} {'PASS' if rec['pass'] else 'FAIL'} {task:26} {entry:22} #{rep} {rec['status']:8} {rec['wall_seconds']:6.0f}s {cost:>9}  total ${spent:.3f}", flush=True)
            if rec["status"] != "infra":
                return
            shutil.rmtree(base.with_name(f"{base.name}-infra{attempt}"), ignore_errors=True)
            shutil.move(base, base.with_name(f"{base.name}-infra{attempt}"))
        # Twice in a row is an outage or a plan limit: leave the rest of this entry for a later start.
        blocked.add(entry)
        print(f"      {entry} paused after two infrastructure failures: {rec['final_message'][:160]!r}", flush=True)

    # At most one run per entry at a time, so a provider never competes with itself.
    with concurrent.futures.ThreadPoolExecutor(args.jobs) as pool:
        while plan or running:
            while len(running) < args.jobs and spent < args.budget:
                nxt = next((p for p in plan if p[2] not in blocked and (args.overlap or p[2] not in busy)), None)
                if not nxt:
                    break
                plan.remove(nxt)
                busy.add(nxt[2])
                running[pool.submit(job, *nxt)] = nxt[2]
            if not running and spent < args.budget:
                print(f"paused entries: {sorted(blocked)}, {len(plan)} runs left")
                break
            if not running:
                print(f"stopped: computed cost ${spent:.2f} reached the ${args.budget:.2f} budget, {len(plan)} runs left")
                break
            finished, _ = concurrent.futures.wait(running, return_when=concurrent.futures.FIRST_COMPLETED)
            for f in finished:
                busy.discard(running.pop(f))
                f.result()


def cmd_rescore(args):
    paths = sorted((RESULTS / args.name).glob("*/*/result.json"))
    tasks = evals.task_dirs(sorted({p.parent.parent.name for p in paths}))  # retired tasks too, for old results
    for path in paths:
        rec = load_json(path)
        work = ROOT / "work" / "rescore" / uuid.uuid4().hex[:8]
        work.mkdir(parents=True)
        evals.clone(BASES / rec["task"], work / "tree")
        if (path.parent / "diff.patch").stat().st_size:
            sh(["git", "apply", "--whitespace=nowarn", str(path.parent / "diff.patch")], cwd=work / "tree")
        score, log = evals.score(load_json(tasks[rec["task"]] / "task.json"), tasks[rec["task"]], work / "tree", work / "score")
        shutil.rmtree(work)
        before, rec["score"], rec["pass"] = rec["pass"], score, score["pass"] and rec["status"] != "infra"
        (path.parent / "score.log").write_text(log)
        save_json(path, rec)
        print(f"{rec['task']:24} {path.parent.name:26} {before} -> {rec['pass']}")


def cmd_billing(args):
    """Runs of one entry never overlap, so each run's requests are the log rows for its model in its time window."""
    key = (evals.HOME / ".config" / "aiand" / "api-key").read_text().strip()
    rows, cursor = [], ""
    while True:
        page = json.loads(sh(["curl", "-fsS", "-m", "30", "-H", "@-", f"https://api.aiand.com/logs?range=24h&limit=100{cursor}"],
                             input=f"Authorization: Bearer {key}\n").stdout)
        rows += page["data"]
        if not page["has_more"]:
            break
        cursor = f"&after={page['next_after']}&after_id={page['next_after_id']}".replace("+", "%2B").replace(" ", "%20")
    when = lambda text: dt.datetime.fromisoformat(text.replace(" ", "T") + ("00" if text[-3] == "+" and len(text.split("+")[-1]) == 2 else ""))
    for r in load_all(args.name):
        if r["provider"] != "aiand":
            continue
        start = dt.datetime.fromisoformat(r["started"])
        end = start + dt.timedelta(seconds=r["wall_seconds"] + 2)
        mine = [x for x in rows if x["model"] == r["model"] and start <= when(x["request_at"]) <= end]
        billed = sum(float(x["cost"] or 0) for x in mine)
        errors = [x["status_code"] for x in mine if x["status_code"] >= 400]
        print(f"{r['task']:24} {r['entry']:22} requests {len(mine):3}  billed ${billed:.5f}  computed ${r['cost_usd']:.5f}  errors {errors or 'none'}")


def known_entries():
    """The line-up plus the entries that ran only in the pilot, so old results keep their labels."""
    cfg = load_json(ROOT / "entries.json")
    return {**cfg["entries"], **cfg.get("pilot", {})}


def summarise(rows):
    """Pass rates, cost and time per entry, and paired bootstraps over tasks between the candidates."""
    lineup = known_entries()
    entries = [e for e in lineup if any(r["entry"] == e for r in rows)]
    tasks = sorted({r["task"] for r in rows})
    rate = {(e, t): [r["pass"] for r in rows if r["entry"] == e and r["task"] == t] for e in entries for t in tasks}
    mean = lambda v: sum(v) / len(v)
    per_entry = {}
    for e in entries:
        mine = [r for r in rows if r["entry"] == e]
        solved, times = sum(r["pass"] for r in mine), sorted(r["wall_seconds"] for r in mine)
        plan = lineup[e]["provider"] == "claude"  # runs on a subscription, so it has no computed cost
        cost = None if plan else sum(r["cost_usd"] or 0 for r in mine)
        per_entry[e] = {
            "solved": solved, "runs": len(mine), "pass_rate": solved / len(mine), "cost_usd": cost,
            "cost_per_solved_usd": cost / solved if solved and not plan else None,
            "median_seconds": times[len(times) // 2], "mean_seconds": mean(times), "max_seconds": times[-1],
            "mean_output_tokens": mean([r["tokens"]["output"] for r in mine]), "mean_tool_errors": mean([r["tool_errors"] for r in mine]),
            "permission_denials": sum(r["permission_denials"] for r in mine),
            "deleted_tests": sum(len(r["existing_tests_deleted"]) for r in mine), "api_retries": sum(len(r["api_retries"]) for r in mine),
        }
    rng, pairs = random.Random(1), []
    candidates = [e for e in entries if lineup[e]["provider"] != "claude"]
    for i, a in enumerate(candidates):
        for b in candidates[i + 1:]:
            diff = [mean(rate[a, t]) - mean(rate[b, t]) for t in tasks if rate[a, t] and rate[b, t]]
            draws = sorted(mean(rng.choices(diff, k=len(diff))) for _ in range(20000))
            lo, hi = draws[1000], draws[18999]
            pairs.append({"a": a, "b": b, "difference": mean(diff), "low": lo, "high": hi, "separates": lo > 0 or hi < 0})
    return {"entries": per_entry, "comparisons": pairs, "solved": {t: {e: [sum(rate[e, t]), len(rate[e, t])] for e in entries} for t in tasks}}


def cmd_stats(args):
    s = summarise(load_all(args.name))
    print("| Task | " + " | ".join(s["entries"]) + " |\n|---|" + "---|" * len(s["entries"]))
    for t, cells in s["solved"].items():
        print(f"| {t} | " + " | ".join(f"{a}/{b}" for a, b in cells.values()) + " |")
    print()
    for e, x in s["entries"].items():
        cost = "cost on the Claude plan" if x["cost_usd"] is None else f"cost ${x['cost_usd']:.2f}  per solved ${x['cost_per_solved_usd'] or 0:.4f}"
        print(f"{e:22} {x['solved']}/{x['runs']} = {x['pass_rate']:6.1%}  {cost}  "
              f"time median {x['median_seconds'] / 60:.1f}m mean {x['mean_seconds'] / 60:.1f}m max {x['max_seconds'] / 60:.1f}m  output {x['mean_output_tokens']:,.0f}  "
              f"tool errors {x['mean_tool_errors']:.1f}  denied {x['permission_denials']}  deleted tests {x['deleted_tests']}  retries {x['api_retries']}")
    print("\nPaired bootstrap over tasks, 90% interval of the pass-rate difference:")
    for p in s["comparisons"]:
        print(f"  {p['a']} - {p['b']}: {p['difference']:+.1%}  [{p['low']:+.1%}, {p['high']:+.1%}]  {'separates' if p['separates'] else 'cannot tell apart'}")


def cmd_export(args):
    """data/NAME.json: results without transcripts, model messages, local paths or anything from this machine."""
    rows, cfg, lineup = load_all(args.name), load_json(ROOT / "entries.json"), known_entries()
    s = summarise(rows)
    tasks = {}
    for name, tdir in evals.task_dirs(list(s["solved"])).items():
        task = load_json(tdir / "task.json")
        repo = "/".join(pathlib.Path(task["repo"]).parts[-2:])
        sha = sh(["git", "-C", str(evals.repo_dir(task)), "rev-parse", task["fix"]]).stdout.strip()
        tasks[name] = {
            "title": task.get("title", name), "repo": repo, "fix": sha, "fix_url": f"https://github.com/{repo}/commit/{sha}",
            "deciding_tests": len(task.get("must_pass") or evals.validation(name).get("discriminating", [])),
            "prompt": (tdir / "prompt.md").read_text().strip(), "solved": s["solved"][name],
        }
    runs = []
    for r in sorted(rows, key=lambda r: (r["task"], r["entry"], r["started"])):
        score = r["score"]
        runs.append({
            "entry": r["entry"], "task": r["task"], "pass": r["pass"], "status": r["status"],
            "failed": {"typecheck": not score["typecheck"], "tests": [t for t, ok in score["hidden"].items() if not ok] + score["regressions"]},
            **{k: r[k] for k in ("wall_seconds", "turns", "tokens", "cost_usd", "tool_calls", "tool_errors")},
            "files_changed": len(r["files"]), "note": r.get("note"),
        })
    out = {
        "name": args.name, "status": "final" if args.final else "preliminary",
        "exported": dt.date.today().isoformat(), "claude_code_versions": sorted({r["claude_code_version"] for r in rows}), "effort": cfg["effort"],
        "entries": {e: {"label": lineup[e].get("label", e), "provider": lineup[e]["provider"], "model": lineup[e]["model"],
                        "reference": lineup[e]["provider"] == "claude", **x} for e, x in s["entries"].items()},
        "comparisons": s["comparisons"], "tasks": tasks, "runs": runs,
    }
    text = json.dumps(out, ensure_ascii=False)
    for what, bad in (("a home path", str(evals.HOME)), ("a user folder", "/Users/")):
        if bad in text:
            raise SystemExit(f"refused: the export contains {what}")
    if evals.SECRET.search(text.encode()) or evals.EXCLUDED_NAMES.search(text):
        raise SystemExit("refused: the export contains something that looks like a credential, or an excluded name")
    save_json(ROOT / "data" / f"{args.name}.json", out)
    print(f"data/{args.name}.json: {len(runs)} runs, {len(tasks)} tasks, {out['status']}")


def load_all(name, infra=False):
    """Counted runs, or the discarded infrastructure failures."""
    return [load_json(p) for p in sorted((RESULTS / name).glob("*/*/result.json")) if ("-infra" in p.parent.name) == infra]


def cmd_report(args):
    rows = load_all(args.name)
    print("| Task | Entry | Result | Input | Cached | Output | Cost | Time | Turns | Tool errors | Denied | Retries |")
    print("|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for r in sorted(rows, key=lambda r: (r["task"], r["entry"])):
        t = r["tokens"]
        why = "" if r["pass"] else f" ({r['status']}; hidden {sum(r['score']['hidden'].values())}/{len(r['score']['hidden'])}, regressions {len(r['score']['regressions'])}, types {'ok' if r['score']['typecheck'] else 'fail'})"
        cost = f"${r['cost_usd']:.4f}" if r["cost_usd"] is not None else "plan"
        print(f"| {r['task']} | {r['entry']} | {'pass' if r['pass'] else 'FAIL'}{why} | {t['input'] + t['cache_write']:,} | {t['cache_read']:,} | {t['output']:,} | {cost} | "
              f"{r['wall_seconds'] / 60:.1f}m | {r['turns']} | {r['tool_errors']} | {r['permission_denials']} | {len(r['api_retries'])} |")
    print(f"\nComputed ai& + Inco cost: ${sum(r['cost_usd'] or 0 for r in rows):.4f} over {len(rows)} runs")
    # Passing diffs for review, with the entry names hidden.
    blind, key = RESULTS / args.name / "blind", {}
    shutil.rmtree(blind, ignore_errors=True)
    blind.mkdir(parents=True)
    for task in sorted({r["task"] for r in rows}):
        passing = [r for r in rows if r["task"] == task and r["pass"]]
        random.shuffle(passing)
        for label, r in zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", passing):
            src = next(p for p in (RESULTS / args.name / task).glob(f"{r['entry']}-*/diff.patch") if load_json(p.parent / "result.json")["started"] == r["started"])
            shutil.copyfile(src, blind / f"{task}-{label}.patch")
            key[f"{task}-{label}"] = r["entry"]
    save_json(RESULTS / args.name / "blind-key.json", key)
