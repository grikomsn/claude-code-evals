import { duration, usd } from '@/lib/format';
import type { Run } from '@/lib/types';

/** What a row needs. Kept small because the explorer island ships every row to the browser. */
export type RunRow = Pick<Run, 'entry' | 'task' | 'pass' | 'status' | 'failed' | 'note' | 'cost_usd' | 'turns'> & {
  seconds: number;
  entryLabel: string;
  taskTitle: string;
  taskHref: string;
};

function Result({ run }: { run: RunRow }) {
  const listed = run.failed.typecheck || run.failed.tests.length > 0;
  const [variant, text] = !run.pass ? ['emergency', 'Failed'] : listed ? [undefined, 'Passed, check'] : ['mint', 'Passed'];
  return <span className="eu-badge" data-variant={variant}>{text}</span>;
}

export function RunList({ runs, showTask = true }: { runs: RunRow[]; showTask?: boolean }) {
  return (
    <ul className="runs">
      {runs.map((run, i) => {
        const listed = run.failed.typecheck || run.failed.tests.length > 0;
        return (
          <li key={i}>
            <div className="runs-what">
              <span className="runs-entry">{run.entryLabel}</span>
              {showTask && <a className="link" href={run.taskHref}>{run.taskTitle}</a>}
            </div>
            <div className="runs-result"><Result run={run} /></div>
            <div className="runs-why">
              {run.status !== 'done' && <p>Run ended as “{run.status}”.</p>}
              {run.failed.typecheck && <p>The type check failed.</p>}
              {run.failed.tests.length > 0 && (
                <ul>{run.failed.tests.map((t) => <li key={t}>{t}</li>)}</ul>
              )}
              {!run.pass && !listed && run.status === 'done' && <p>No failed test recorded.</p>}
              {run.note && <p>{run.note}</p>}
            </div>
            <p className="runs-meta num">{duration(run.seconds)} · {run.turns} turns · {usd(run.cost_usd)}</p>
          </li>
        );
      })}
    </ul>
  );
}
