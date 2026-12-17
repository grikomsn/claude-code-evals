/** The three candidates and the rule's outcome, shaped for EVA-UI's system map (its "triad" decision screen). */
import type { EvaSystemMapData, SystemMapVerdict } from '@/components/evangelion/system-map';
import { candidates, results, tasks, verdict } from './data';
import { duration, list, percent, usd } from './format';
import { standing, type Standing } from './verdict';

const VERDICT: Record<Standing, SystemMapVerdict> = { pick: 'approve', undecided: 'pending', behind: 'reject' };

export function decisionMap(): EvaSystemMapData {
  // The triad layout puts its second node on top, which is where the pick goes.
  const others = candidates.filter((e) => e.id !== verdict.pick.id);
  const order = [others[0], verdict.pick, ...others.slice(1)].filter(Boolean);
  return {
    center: 'harness',
    nodes: [
      { id: 'harness', label: 'claude -p' },
      ...order.map((e) => ({
        id: e.id,
        // The slab's large line is short, so it takes the number and the name goes underneath.
        label: percent(e.pass_rate),
        value: e.label.toUpperCase(),
        status: e.id === verdict.pick.id ? ('ok' as const) : ('idle' as const),
        verdict: VERDICT[standing(e.id)],
        meta: [`SOLVED : ${e.solved}/${e.runs}`, `COST/SOLVED : ${usd(e.cost_per_solved_usd)}`, `MEDIAN : ${duration(e.median_seconds).toUpperCase()}`],
      })),
    ],
    links: order.map((e) => ({ from: e.id, to: 'harness' })),
    plate: {
      code: results.name.toUpperCase(),
      lines: [
        `RUNS : ${results.runs.length}`,
        `TASKS : ${tasks.length}`,
        `EFFORT : ${results.effort.toUpperCase()}`,
        `VERSION : ${list(results.claude_code_versions)}`,
        `STATUS : ${results.status.toUpperCase()}`,
      ],
      title: '決議',
      result: { label: `可決 1/${candidates.length}`, tone: 'ok' },
    },
  };
}
