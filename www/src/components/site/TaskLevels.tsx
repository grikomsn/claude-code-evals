import { EvaLevelBars } from '@/components/evangelion/level-bars';

/** Runs solved per task on EVA-UI's level bars: one column per task, one cell per run. */
export function TaskLevels({ tasks, label }: { tasks: { title: string; solved: number; runs: number }[]; label: string }) {
  return (
    <EvaLevelBars
      box
      label={label}
      segments={Math.max(...tasks.map((t) => t.runs))}
      columns={tasks.map((t, i) => ({
        // The key is the column's accessible name; the number under it matches the list below.
        key: t.title,
        label: <span>{String(i + 1).padStart(2, '0')}</span>,
        value: t.solved,
        max: t.runs,
      }))}
    />
  );
}
