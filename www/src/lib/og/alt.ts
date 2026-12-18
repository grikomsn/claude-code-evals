/** What each share card shows, in words, for people who can't see it. Kept apart from the cards so pages don't load the renderer. */
import { entries, runsOf, tasks, verdict, type TaskRow } from '@/lib/data';
import { duration, plural, usd } from '@/lib/format';
import { site } from '@/lib/site';

export function homeAlt(): string {
  const { pick } = verdict;
  return `${site.question} The answer for my work: ${pick.label}, which solved ${pick.solved} of ${pick.runs} runs at ${usd(pick.cost_per_solved_usd)} per solved task.`;
}

export function resultsAlt(): string {
  const rows = entries.map((e) => {
    const cost = e.cost_per_solved_usd === null ? 'on a Claude plan' : `${usd(e.cost_per_solved_usd)} per solved task`;
    return `${e.label} solved ${e.solved} of ${e.runs} runs, ${cost}, median ${duration(e.median_seconds)}`;
  });
  return `Results by model. ${rows.join('. ')}.`;
}

export function tasksAlt(): string {
  const runs = tasks.flatMap((t) => runsOf(t.id));
  return `A column of cells for each of the ${plural(tasks.length, 'task')}, hardest first, one cell per run: ${runs.filter((r) => r.pass).length} of ${plural(runs.length, 'run')} solved.`;
}

export function taskAlt(task: TaskRow): string {
  const cells = entries.map((e) => `${e.label} ${task.solved[e.id]?.[0] ?? 0} of ${task.solved[e.id]?.[1] ?? 0}`);
  return `${task.title}, a task from ${task.repo}. Runs solved: ${cells.join(', ')}.`;
}
