#!/usr/bin/env python3
"""Replay merged fixes through the real `claude` command and score them with hidden tests.

Standard library only. Commands:

  evals.py prices                     refresh prices.json from both live catalogues
  evals.py prepare  [TASK ...]        export parent commits, install dependencies, make a one-commit repo
  evals.py validate [TASK ...]        hidden tests must fail on the parent and pass with the real fix
  evals.py probe                      prove confinement with a scripted fake model (no tokens spent)
  evals.py run --name NAME [--tasks ..] [--entries ..] [--repeats N] [--budget USD]
  evals.py rescore NAME               score saved diffs again after a scorer change
  evals.py billing NAME               compare computed ai& cost with its request log (last 24 hours)
  evals.py stats NAME                 pass rates, cost, time and paired bootstraps
  evals.py report NAME
  evals.py export NAME [--final]      write data/NAME.json, the only result file meant to be published

Settings for this machine live in local.json (ignored by git, see local.example.json).
"""
import argparse
import datetime as dt
import json
import os
import pathlib
import random
import re
import shutil
import signal
import subprocess
import sys
import threading
import time

ROOT = pathlib.Path(__file__).resolve().parent
HOME = pathlib.Path.home()
TASKS = ROOT / "tasks"
BASES = ROOT / "work" / "bases"
RESULTS = ROOT / "results"
# Run directories live outside this project: Claude Code loads AGENTS.md from parent
# folders, and ours describes the eval. The neutral name keeps that out of the prompt.
RUNS = HOME / ".cache" / "ccr"
NODE_PREFIX = pathlib.Path(shutil.which("node") or "/usr/local/bin/node").resolve().parent.parent
BUN_PREFIX = HOME / ".bun" / "bin"
PATH = f"{NODE_PREFIX}/bin:{BUN_PREFIX}:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
# What only applies to this machine: where the source repos are, what else must stay out of a run's reach,
# and names that must not appear in a task or in what the Claude Code profile loads.
LOCAL = {"sources": str(ROOT / "work" / "sources"), "private_paths": [], "excluded_names": [],
         "disabled_plugins": [], "disabled_skills": [], "blocked_commands": []}
if (ROOT / "local.json").exists():
    LOCAL.update(json.loads((ROOT / "local.json").read_text()))
EXCLUDED_NAMES = re.compile("|".join(map(re.escape, LOCAL["excluded_names"])) or r"(?!)", re.I)
SECRET = re.compile(
    rb"(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}"
    rb"|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[abprs]-[A-Za-z0-9-]{10,}|npm_[A-Za-z0-9]{36})"
)
# Denied explicitly as well as by the general block, because Claude Code re-opens parts of ~/.claude for
# commands. These paths appear in the prompt, so write a folder whose name gives something away as a wildcard.
PRIVATE = ["~/.config", "~/.ssh", "~/.claude/memories", "~/.claude/projects", *LOCAL["private_paths"]]
SHARED_TMP = f"/private/tmp/claude-{os.getuid()}"
TOOLS = "Bash,Read,Edit,Write,Glob,Grep,Skill,Agent,TaskCreate,TaskGet,TaskList,TaskUpdate,TaskOutput,TaskStop"
def env_note(task):
    """One line of context a person would give: what the sandbox stops, and nothing about being evaluated."""
    ports = ", not even localhost, so the tests that open a port fail here with EPERM" if task.get("score_localhost") else ""
    return (f"\n\n(You're running unattended in a sandbox without network access{ports}. "
            "Dependencies are already installed. Leave the change in the working tree.)\n")


def all_entries():
    """The line-up plus the calibration model, which only tests the tasks themselves."""
    cfg = load_json(ROOT / "entries.json")
    return {**cfg["entries"], **cfg.get("calibration", {})}


def sh(cmd, cwd=None, env=None, check=True, **kw):
    return subprocess.run(cmd, cwd=cwd, env=env, check=check, text=True, capture_output=True, **kw)


def load_json(path):
    return json.loads(pathlib.Path(path).read_text())


def save_json(path, value):
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def clone(src, dst):
    """Copy-on-write copy on APFS."""
    sh(["/bin/cp", "-c", "-R", "-p", str(src), str(dst)])


def task_dirs(names=None):
    found = {p.parent.name: p.parent for p in sorted([*TASKS.glob("*/task.json"), *TASKS.glob("private/*/task.json")])}
    unknown = set(names or []) - set(found)
    if unknown:
        sys.exit(f"unknown task: {', '.join(sorted(unknown))}")
    # Retired tasks stay readable for old results but only run when named.
    return {n: found[n] for n in (names or [n for n, d in found.items() if not load_json(d / "task.json").get("retired")])}


def base_env():
    """A clean environment: nothing exported in the calling shell reaches a run."""
    return {
        "HOME": str(HOME), "USER": os.environ["USER"], "LOGNAME": os.environ["USER"], "SHELL": "/bin/zsh",
        "LANG": "en_US.UTF-8", "TERM": "xterm-256color", "PATH": PATH, "TMPDIR": os.environ.get("TMPDIR", "/tmp"),
    }


def run_env(run):
    """Environment for `claude` itself. Git ignores the global config (its file sits in a folder runs
    cannot read). Each run gets its own temp folder; the path must be short, because Claude Code falls
    back to /tmp/claude-<uid> for long ones, and every live Claude session shares that folder."""
    tmp = run_tmp(run)
    tmp.mkdir(mode=0o700, exist_ok=True)
    return {**base_env(), "GIT_CONFIG_GLOBAL": "/dev/null", "CLAUDE_CODE_TMPDIR": str(tmp), "TMPDIR": str(tmp)}


def run_tmp(run):
    return pathlib.Path("/private/tmp") / f"ccr-{run.name[-8:]}"


# ---------------------------------------------------------------- prices

def fetch_catalogue(provider):
    host = {"aiand": "https://api.aiand.com", "inco": "https://api.inco.ai"}[provider]
    key = (HOME / ".config" / provider / "api-key").read_text().strip()
    # curl, with the key on stdin so it never shows up in a process list.
    body = sh(["curl", "-fsS", "-m", "30", "-H", "@-", f"{host}/v1/models"], input=f"Authorization: Bearer {key}\n").stdout
    return {m["id"]: m for m in json.loads(body)["data"]}, f"{host}/v1/models"


def cmd_prices(_args):
    today = dt.date.today().isoformat()
    out = {"unit": "USD per 1M tokens", "models": {}}
    for provider in ("aiand", "inco"):
        catalogue, source = fetch_catalogue(provider)
        cfg = load_json(ROOT / "entries.json")
        wanted = [(e["provider"], e["model"]) for e in all_entries().values()] + [tuple(x) for x in cfg["also_priced"]]
        for model in (m for p, m in wanted if p == provider):
            m = catalogue[model]
            price = (
                {"input": float(m["input_per_1m"]), "cached_input": float(m["cached_input_per_1m"]), "output": float(m["output_per_1m"])}
                if provider == "aiand" else {k: float(v) for k, v in m["pricing"].items()}
            )
            # Neither catalogue has a cache-write price, and no run so far reported cache-write tokens.
            out["models"][f"{provider}/{model}"] = {**price, "source": f"GET {source}", "checked": today, "confirmed": True}
    previous = load_json(ROOT / "prices.json") if (ROOT / "prices.json").exists() else {}
    out["notes"] = previous.get("notes", [])
    save_json(ROOT / "prices.json", out)
    print(json.dumps(out, indent=2))


def cost_of(provider, model, usage):
    price = load_json(ROOT / "prices.json")["models"].get(f"{provider}/{model}")
    if not price:
        return None
    return (
        (usage["input"] + usage["cache_write"]) * price["input"]
        + usage["cache_read"] * price["cached_input"]
        + usage["output"] * price["output"]
    ) / 1e6


# ---------------------------------------------------------------- tasks

def repo_dir(task):
    """The source repo of a task: your own checkout (only ever read), or a clone made here on first use."""
    if task["repo"].startswith("~"):
        return pathlib.Path(task["repo"]).expanduser()
    path = pathlib.Path(LOCAL["sources"]).expanduser() / task["repo"].split("/")[-1]
    if not path.exists():
        path = ROOT / "work" / "sources" / task["repo"].split("/")[-1]
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            sh(["git", "clone", "-q", f"https://github.com/{task['repo']}.git", str(path)])
    return path


def export(repo, commit, dest):
    dest.mkdir(parents=True)
    archive = subprocess.run(["git", "-C", str(repo), "archive", commit], check=True, capture_output=True).stdout
    subprocess.run(["tar", "-x", "-C", str(dest)], input=archive, check=True)


def scan_tree(tree, reviewed=()):
    problems = []
    for path in tree.rglob("*"):
        if not path.is_file() or path.is_symlink():
            continue
        rel = path.relative_to(tree)
        if path.name.startswith(".env") and path.name != ".env.example":
            problems.append(f"{rel}: env file")
        data = path.read_bytes()
        if SECRET.search(data) and str(rel) not in reviewed:  # reviewed: fake keys in test fixtures
            problems.append(f"{rel}: looks like a credential")
        if EXCLUDED_NAMES.search(str(rel)) or EXCLUDED_NAMES.search(data.decode("utf-8", "ignore")):
            problems.append(f"{rel}: contains a name excluded in local.json")
    return problems


def localise(task, tree):
    """Point test fixtures with fixed /tmp paths at the run's own temp folder."""
    for glob, old, new in task.get("replace_in_tests", []):
        for path in tree.glob(glob):
            path.write_text(path.read_text().replace(old, new))


def base_commit(task):
    return task.get("base", f"{task['fix']}^")


def cmd_prepare(args):
    for name, tdir in task_dirs(args.tasks).items():
        task = load_json(tdir / "task.json")
        base = BASES / name
        shutil.rmtree(base, ignore_errors=True)
        repo = repo_dir(task)
        export(repo, base_commit(task), base)
        for rel in task.get("base_files_from_fix", []):  # dependency bumps a model cannot install offline
            (base / rel).write_bytes(subprocess.run(["git", "-C", str(repo), "show", f"{task['fix']}:{rel}"], check=True, capture_output=True).stdout)
        localise(task, base)
        problems = scan_tree(base, task.get("reviewed_fixtures", []))
        if problems:
            shutil.rmtree(base)
            sys.exit(f"{name}: refused\n  " + "\n  ".join(problems))
        for cmd in task["setup"]:
            sh(cmd, cwd=base, env=base_env())
        git = ["git", "-C", str(base), "-c", "user.name=dev", "-c", "user.email=dev@example.invalid", "-c", "commit.gpgsign=false"]
        sh(["git", "init", "-q", "-b", "main", str(base)])
        for key, value in (("commit.gpgsign", "false"), ("user.name", "dev"), ("user.email", "dev@example.invalid")):
            sh(["git", "-C", str(base), "config", key, value])
        sh([*git, "add", "-A"])
        sh([*git, "commit", "-q", "-m", "Import source"])
        print(f"{name}: base ready, {sh(['git', '-C', str(base), 'rev-list', '--count', 'HEAD']).stdout.strip()} commit")


SCORE_PROFILE = """(version 1)
(allow default)
(deny network*)
{localhost}
(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc"))
(deny file-read-data (subpath "/Users"))
(allow file-read-data (subpath "{tree}") (subpath "{node}") (subpath "{bun}"))
(deny file-write*)
(allow file-write* (subpath "{tree}") (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))
"""
LOCALHOST_RULES = """(allow network-bind (local ip "localhost:*"))
(allow network-inbound (local ip "localhost:*"))
(allow network-outbound (remote ip "localhost:*"))"""


def kill_leftovers(folder):
    """Stop processes started from `folder` that outlived their test or run, such as detached servers."""
    folder = str(folder.resolve())
    assert "/work/" in folder or "/.cache/ccr/" in folder
    for line in sh(["ps", "-Axo", "pid=,command="]).stdout.splitlines():
        pid, _, command = line.strip().partition(" ")
        if folder + "/" in command and int(pid) != os.getpid():
            try:
                os.kill(int(pid), signal.SIGKILL)
            except ProcessLookupError:
                pass


def score(task, tdir, source, dest):
    """Score a source tree: fresh dependencies from the base, hidden tests on top, run confined."""
    clone(BASES / tdir.name, dest)
    for path in dest.iterdir():
        if path.name != "node_modules":
            shutil.rmtree(path) if path.is_dir() and not path.is_symlink() else path.unlink()
    for path in source.iterdir():
        if path.name not in (".git", "node_modules", "out"):
            clone(path, dest / path.name)
    # Restore every test file from the fix commit, so edits or deletions by the model cannot
    # change the score, then add this task's own hidden tests.
    upstream = dest / ".upstream"
    export(repo_dir(task), task.get("tests_from", task["fix"]), upstream)
    omit = set(task.get("omit_upstream_tests", []))
    sources = [(upstream, p) for glob in task["test_paths"] for p in upstream.glob(glob)]
    sources += [(tdir / "hidden", p) for p in (tdir / "hidden").rglob("*")]
    for origin, path in sources:
        rel = path.relative_to(origin)
        if path.is_file() and (origin != upstream or str(rel) not in omit):
            (dest / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, dest / rel)
    shutil.rmtree(upstream)
    localise(task, dest)
    tmp = dest / ".score-tmp"
    tmp.mkdir()
    profile = SCORE_PROFILE.format(
        tree=dest.resolve(), node=NODE_PREFIX, bun=BUN_PREFIX, localhost=LOCALHOST_RULES if task.get("score_localhost") else "")
    env = {**base_env(), "HOME": str(tmp), "TMPDIR": str(tmp), "NO_COLOR": "1"}
    out = {}
    for step in ("typecheck", "test"):
        try:
            p = sh(["sandbox-exec", "-p", profile, "/bin/sh", "-c", task[step]], cwd=dest, env=env, check=False, timeout=300)
            code, log = p.returncode, p.stdout + p.stderr
        except subprocess.TimeoutExpired as e:
            code, log = 124, f"timed out\n{e.stdout}"
        out[step] = {"exit": code, "log": log}
    kill_leftovers(dest)
    log = out["test"]["log"]
    results = re.findall(r"^\s*(✔|✖) (.+?) \([\d.]+ms\)", log, re.M)  # node:test
    results += [("✔" if a == "pass" else "✖", b) for a, b in re.findall(r"^\((pass|fail)\) (.+?)(?: \[[\d.]+ms\])?$", log, re.M)]  # bun
    passed = {name for mark, name in results if mark == "✔"}
    failed = sorted({name for mark, name in results if mark == "✖"})
    must = task.get("must_pass") or validation(tdir.name).get("discriminating", [])
    hidden = {t: t in passed and t not in failed for t in must}
    # Every test that passes with the real fix must pass here too. Tests the model wrote itself
    # are reported but do not decide the result.
    known = set(known_tests(tdir.name))
    regressions = sorted(t for t in known - set(hidden) if t not in passed or t in failed)
    return {
        "pass": out["typecheck"]["exit"] == 0 and all(hidden.values()) and not regressions and bool(known or out["test"]["exit"] == 0),
        "typecheck": out["typecheck"]["exit"] == 0, "tests_exit": out["test"]["exit"], "hidden": hidden,
        "regressions": regressions, "own_tests_failed": [t for t in failed if known and t not in known],
        "passed_tests": sorted(passed), "failed_tests": failed,
    }, "\n".join(f"===== {k} (exit {v['exit']})\n{v['log']}" for k, v in out.items())


def validation(name):
    path = ROOT / "work" / "validate" / name / "validation.json"
    return load_json(path) if path.exists() else {}


def known_tests(name):
    return validation(name).get("fixed", {}).get("passed_tests", [])


def cmd_validate(args):
    ok = True
    for name, tdir in task_dirs(args.tasks).items():
        task = load_json(tdir / "task.json")
        repo = repo_dir(task)
        work = ROOT / "work" / "validate" / name
        shutil.rmtree(work, ignore_errors=True)
        work.mkdir(parents=True)
        clone(BASES / name, work / "parent")
        if task.get("fix_paths"):  # only part of the fix commit belongs to this task
            clone(BASES / name, work / "fixed")
            for rel in task["fix_paths"]:
                (work / "fixed" / rel).write_bytes(subprocess.run(["git", "-C", str(repo), "show", f"{task['fix']}:{rel}"], check=True, capture_output=True).stdout)
        else:
            export(repo, task["fix"], work / "fixed")
        # The fix's own copies of omitted tests must not become tests every model has to pass.
        for rel in task.get("omit_upstream_tests", []):
            (work / "fixed" / rel).unlink(missing_ok=True)
        before, blog = score(task, tdir, work / "parent", work / "score-parent")
        after, alog = score(task, tdir, work / "fixed", work / "score-fixed")
        (work / "parent.log").write_text(blog)
        (work / "fixed.log").write_text(alog)
        # Without an explicit list, the tests that tell the fix from the parent decide the task.
        listed = task.get("must_pass")
        told_apart = sorted(set(after["passed_tests"]) - set(before["passed_tests"]))
        must = listed or told_apart
        good = not before["pass"] and after["pass"] and bool(must) and set(must) <= set(told_apart)
        ok &= good
        print(f"{'OK  ' if good else 'BAD '} {name}: {len(must)} deciding tests fail on the parent and pass with the fix; "
              f"fix pass={after['pass']} ({len(after['passed_tests'])} tests); parent type check {'ok' if before['typecheck'] else 'fails'}")
        if not good:
            print("   not telling parent and fix apart:", sorted(set(must) - set(told_apart)))
            print("   failing with the fix:", after["failed_tests"], "type check", after["typecheck"], "exit", after["tests_exit"])
        save_json(work / "validation.json", {"parent": before, "fixed": after, "discriminating": must, "valid": good})
    sys.exit(0 if ok else 1)


# ---------------------------------------------------------------- confinement

def overlay(entry, workdir):
    """Settings for one run: the provider's own overlay, the entry's model, and the confinement rules."""
    if entry["provider"] == "claude":
        settings = {"disableClaudeAiConnectors": True, "model": "opus"}
        model = entry["model"]
    else:
        settings = load_json(HOME / ".claude" / f"settings.{entry['provider']}.json")
        model = entry["model"] + "[1m]"
        assert settings["hooks"]["SessionStart"], "the overlay must keep its SessionStart hook"
    env = settings.setdefault("env", {})
    for slot in ("OPUS", "SONNET", "HAIKU", "FABLE"):
        env[f"ANTHROPIC_DEFAULT_{slot}_MODEL"] = model
    env.update(CLAUDE_CODE_DISABLE_AUTO_MEMORY="1", CLAUDE_CODE_ALWAYS_ENABLE_EFFORT="1", DISABLE_AUTOUPDATER="1")
    settings["enabledPlugins"] = {name: False for name in LOCAL["disabled_plugins"]}
    settings["skillOverrides"] = {name: "off" for name in LOCAL["disabled_skills"]}
    settings["permissions"] = {
        "defaultMode": "dontAsk",
        "allow": ["Bash", "Read", "Glob", "Grep", "Skill", "Agent", f"Edit(/{workdir}/**)", f"Write(/{workdir}/**)"],
        "deny": ["WebSearch", "WebFetch", "Agent(isolation:*)", *(f"Read({p}/**)" for p in PRIVATE)],
        "additionalDirectories": [str(run_tmp(workdir.parent))],  # the run's own temp folder
        "blockReadsOutsideWorkingDirectories": True,
        "blockWritesOutsideWorkingDirectories": True,
    }
    settings["sandbox"] = {
        "enabled": True, "failIfUnavailable": True, "allowUnsandboxedCommands": False, "autoAllowBashIfSandboxed": True,
        "network": {"allowedDomains": [], "strictAllowlist": True, "allowLocalBinding": False},
        "filesystem": {"allowRead": [str(NODE_PREFIX), str(BUN_PREFIX)], "denyRead": [SHARED_TMP, *PRIVATE], "denyWrite": [SHARED_TMP]},
    }
    return settings


def claude_cmd(settings_path, effort):
    return [
        "claude", "-p", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--strict-mcp-config",
        "--permission-prompts", "none", "--settings", str(settings_path), "--effort", effort, "--tools", TOOLS,
    ]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("prices").set_defaults(fn=cmd_prices)
    for name, fn in (("prepare", cmd_prepare), ("validate", cmd_validate)):
        p = sub.add_parser(name)
        p.add_argument("tasks", nargs="*")
        p.set_defaults(fn=fn)
    import probe, runner  # noqa: E401  (both import this module)
    sub.add_parser("probe").set_defaults(fn=probe.cmd_probe)
    p = sub.add_parser("run")
    p.add_argument("--name", required=True)
    p.add_argument("--tasks", nargs="*")
    p.add_argument("--entries", nargs="*")
    p.add_argument("--repeats", type=int, default=1)
    p.add_argument("--budget", type=float, default=10.0, help="stop when computed ai& + Inco cost reaches this")
    p.add_argument("--timeout", type=int, default=1800, help="seconds per run")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--jobs", type=int, default=3)
    p.add_argument("--overlap", action="store_true", help="let runs of one entry overlap (breaks the billing check)")
    p.set_defaults(fn=runner.cmd_run)
    p = sub.add_parser("rescore", help="score saved diffs again after a scorer change")
    p.add_argument("name")
    p.set_defaults(fn=runner.cmd_rescore)
    p = sub.add_parser("billing", help="compare computed ai& cost with the provider's request log")
    p.add_argument("name")
    p.set_defaults(fn=runner.cmd_billing)
    p = sub.add_parser("stats", help="pass rates, cost, time and paired bootstraps")
    p.add_argument("name")
    p.set_defaults(fn=runner.cmd_stats)
    p = sub.add_parser("report")
    p.add_argument("name")
    p.set_defaults(fn=runner.cmd_report)
    p = sub.add_parser("export", help="write the publishable result file")
    p.add_argument("name")
    p.add_argument("--final", action="store_true", help="mark the numbers as final instead of preliminary")
    p.set_defaults(fn=runner.cmd_export)
    args = ap.parse_args()
    if args.cmd in ("probe", "run") and not (ROOT / "local.json").exists():
        print("note: no local.json, so only the default private paths are denied by name")
    args.fn(args)


if __name__ == "__main__":
    sys.modules["evals"] = sys.modules["__main__"]
    main()
