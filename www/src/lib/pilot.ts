/**
 * Reads data/pilot.json: the three-task pilot run before the full bench, one run per model and task. It is
 * kept for the models that ran only there. Every run passed, so it ranks nothing; it does show cost.
 */
import raw from '../../../data/pilot.json';
import type { Entry, Results } from './types';

export const pilot = raw as unknown as Results;

const cost = (e: Entry) => e.cost_per_solved_usd ?? Infinity;
/** Cheapest first, the reference last. */
export const pilotEntries = Object.entries(pilot.entries)
  .map(([id, e]) => ({ id, ...e }))
  .sort((x, y) => Number(x.reference) - Number(y.reference) || cost(x) - cost(y) || x.median_seconds - y.median_seconds);

export const pilotTasks = Object.values(pilot.tasks).map((t) => t.title);
export const allPassed = pilot.runs.every((r) => r.pass);
