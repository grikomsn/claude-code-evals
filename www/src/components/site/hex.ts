import type { Run } from '@/lib/types';

/** Hexagon geometry shared by the two run charts: pointy-top, 10 units wide, rows offset by half. */
export const W = 10;
const R = W / Math.sqrt(3);
export const ROW = R * 1.5;

export const height = (rows: number) => (rows - 1) * ROW + 2 * R;

export const center = (col: number, row: number) => ({
  x: (col + 0.5) * W + (row % 2 ? W / 2 : 0),
  y: R + row * ROW,
});

export function hexagon(x: number, y: number, scale = 0.91): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${(x + R * scale * Math.cos(a)).toFixed(2)},${(y + R * scale * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

export type Mark = 'pass' | 'fail' | 'check' | 'missing';

/** "check" is a passing run that still lists a failure, which the harness should never produce. */
export function markOf(run: Pick<Run, 'pass' | 'failed'> | undefined): Mark {
  if (!run) return 'missing';
  if (!run.pass) return 'fail';
  return run.failed.typecheck || run.failed.tests.length ? 'check' : 'pass';
}

export const MARK_LABEL: Record<Mark, string> = {
  pass: 'Passed',
  fail: 'Failed',
  check: 'Passed, but lists a failure',
  missing: 'No run',
};
