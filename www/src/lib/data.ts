/**
 * Reads data/full.json at build time and derives everything the pages show. Import this from .astro and
 * .mdx files only: an island that imported it would ship the whole file to the browser.
 */
import raw from '../../../data/full.json';
import type { Comparison, Entry, Results, Run, Task } from './types';

export const results = raw as unknown as Results;
export const isFinal = results.status === 'final';

export type EntryRow = Entry & { id: string };
export type TaskRow = Task & { id: string };

check(results);

/** Candidates by pass rate, then cost per solved task, then time. This is display order, not a verdict. */
export const candidates: EntryRow[] = rows(results.entries)
  .filter((e) => !e.reference)
  .sort((x, y) => y.pass_rate - x.pass_rate || byCostThenTime(x, y));
export const references: EntryRow[] = rows(results.entries).filter((e) => e.reference);
export const entries: EntryRow[] = [...candidates, ...references];
export const entryById = Object.fromEntries(entries.map((e) => [e.id, e]));

const share = (t: Task) => {
  const cells = Object.values(t.solved);
  return cells.reduce((sum, [solved, runs]) => sum + (runs ? solved / runs : 0), 0) / cells.length;
};
/** Hardest first. */
export const tasks: TaskRow[] = rows(results.tasks).sort((x, y) => share(x) - share(y) || x.id.localeCompare(y.id));

export const runsOf = (task: string, entry?: string): Run[] =>
  results.runs.filter((r) => r.task === task && (!entry || r.entry === entry));

/** Runs planned per task: the most any task has. A task with fewer is still missing some. */
export const repeats = (entry: string) => Math.max(...tasks.map((t) => t.solved[entry]?.[1] ?? 0));

/** Tasks every entry solved in every run. They say nothing about which model is better. */
export const unanimous = tasks.filter((t) => Object.values(t.solved).every(([solved, runs]) => solved === runs));

export const repos = [...new Set(tasks.map((t) => t.repo))];

/** The comparison of two candidates, seen from `a`. */
export function compare(a: string, b: string): Comparison {
  const hit = results.comparisons.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  if (!hit) throw new Error(`data: no comparison between ${a} and ${b}`);
  return hit.a === a ? hit : { ...hit, a, b, difference: -hit.difference, low: -hit.high, high: -hit.low };
}

/**
 * The rule from AGENTS.md: rank by pass rate, but a lead only counts if its interval excludes zero.
 * Candidates that can't be told apart from the best one are compared by cost per solved task, then time.
 */
export const verdict = (() => {
  const best = candidates[0];
  const others = candidates.slice(1);
  const tied = others.filter((e) => !compare(best.id, e.id).separates);
  const behind = others.filter((e) => compare(best.id, e.id).separates);
  const pick = [best, ...tied].sort(byCostThenTime)[0];
  return { best, tied, behind, pick };
})();

function rows<T>(record: Record<string, T>): (T & { id: string })[] {
  return Object.entries(record).map(([id, value]) => ({ id, ...value }));
}

function byCostThenTime(x: Entry, y: Entry): number {
  const cost = (e: Entry) => e.cost_per_solved_usd ?? Infinity;
  return cost(x) === cost(y) ? x.median_seconds - y.median_seconds : cost(x) - cost(y);
}

/** Stop the build rather than publish two numbers that contradict each other. */
function check(d: Results): void {
  const problems: string[] = [];
  const count = (runs: Run[]) => `${runs.filter((r) => r.pass).length}/${runs.length}`;
  for (const r of d.runs) {
    if (!d.entries[r.entry]) problems.push(`run with unknown entry ${r.entry}`);
    if (!d.tasks[r.task]) problems.push(`run with unknown task ${r.task}`);
    if (r.pass && (r.failed.typecheck || r.failed.tests.length))
      console.warn(`data: ${r.entry} on ${r.task} passed but lists failures; the site marks it`);
  }
  for (const [id, e] of Object.entries(d.entries)) {
    const seen = count(d.runs.filter((r) => r.entry === id));
    if (seen !== `${e.solved}/${e.runs}`) problems.push(`${id}: summary says ${e.solved}/${e.runs}, runs say ${seen}`);
    for (const [task, t] of Object.entries(d.tasks)) {
      const [solved, runs] = t.solved[id] ?? [0, 0];
      const cell = count(d.runs.filter((r) => r.entry === id && r.task === task));
      if (cell !== `${solved}/${runs}`) problems.push(`${id} on ${task}: summary says ${solved}/${runs}, runs say ${cell}`);
    }
  }
  if (!Object.values(d.entries).some((e) => !e.reference)) problems.push('no candidates');
  if (problems.length) throw new Error(`data/full.json is inconsistent:\n  ${problems.join('\n  ')}`);
}
