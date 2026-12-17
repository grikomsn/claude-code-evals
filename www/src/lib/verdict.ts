import { candidates, compare, verdict } from './data';
import { duration, list, usd } from './format';

/**
 * The answer in words, worked out from the data so a re-run can't leave an old sentence behind.
 * Pass `named` when the pick's name stands right above the text.
 */
export function reasons({ named = false } = {}): string[] {
  const { best, tied, behind, pick } = verdict;
  const out = [`${named && pick.id === best.id ? 'It' : best.label} solved ${best.solved} of ${best.runs} runs, the most of the ${candidates.length} candidates.`];
  if (behind.length) out.push(`Its lead over ${list(behind.map((e) => e.label))} is more than chance.`);
  if (tied.length) {
    const rivals = [best, ...tied].filter((e) => e.id !== pick.id);
    out.push(
      `Its lead over ${list(tied.map((e) => e.label))} could be chance, so cost per solved task decides: ` +
        `${usd(pick.cost_per_solved_usd)} for ${pick.label} against ${list(rivals.map((e) => `${usd(e.cost_per_solved_usd)} for ${e.label}`))}.`,
    );
    if (rivals.some((e) => e.cost_per_solved_usd === pick.cost_per_solved_usd))
      out.push(`Costs are level, so median time decides: ${duration(pick.median_seconds)} for ${pick.label}.`);
  }
  return out;
}

/** Every candidate against the one with the highest pass rate. */
export const againstBest = candidates.filter((e) => e.id !== verdict.best.id).map((e) => compare(verdict.best.id, e.id));

