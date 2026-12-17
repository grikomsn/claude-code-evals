import type { RunRow } from '@/components/site/RunList';
import { entries, entryById, results, tasks } from './data';
import { href } from './site';
import type { Run } from './types';

export function toRow(r: Run): RunRow {
  return {
    entry: r.entry, task: r.task, pass: r.pass, status: r.status, failed: r.failed, note: r.note,
    cost_usd: r.cost_usd, turns: r.turns, seconds: r.wall_seconds,
    entryLabel: entryById[r.entry].label, taskTitle: results.tasks[r.task].title, taskHref: href(`/tasks/${r.task}/`),
  };
}

/** All runs in the order the site lists things: hardest task first, then by entry. */
export const allRows: RunRow[] = tasks.flatMap((t) =>
  entries.flatMap((e) => results.runs.filter((r) => r.task === t.id && r.entry === e.id).map(toRow)),
);
