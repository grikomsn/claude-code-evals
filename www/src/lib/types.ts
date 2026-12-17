/** The shape of data/full.json, as written by `evals.py export`. */
export interface Entry {
  label: string;
  provider: string;
  model: string;
  reference: boolean;
  solved: number;
  runs: number;
  pass_rate: number;
  /** null when the entry runs on a Claude subscription */
  cost_usd: number | null;
  cost_per_solved_usd: number | null;
  median_seconds: number;
  mean_seconds: number;
  max_seconds: number;
  mean_output_tokens: number;
  mean_tool_errors: number;
  permission_denials: number;
  deleted_tests: number;
  api_retries: number;
}

export interface Comparison {
  a: string;
  b: string;
  difference: number;
  low: number;
  high: number;
  separates: boolean;
}

export interface Task {
  title: string;
  repo: string;
  fix: string;
  fix_url: string;
  deciding_tests: number;
  prompt: string;
  /** entry id to [solved, runs] */
  solved: Record<string, [number, number]>;
}

export interface Run {
  entry: string;
  task: string;
  pass: boolean;
  status: string;
  failed: { typecheck: boolean; tests: string[] };
  wall_seconds: number;
  turns: number;
  tokens: { input: number; output: number; cache_read: number; cache_write: number };
  cost_usd: number | null;
  tool_calls: number;
  tool_errors: number;
  files_changed: number;
  note: string | null;
}

export interface Results {
  name: string;
  status: string;
  exported: string;
  claude_code_versions: string[];
  effort: string;
  entries: Record<string, Entry>;
  comparisons: Comparison[];
  tasks: Record<string, Task>;
  runs: Run[];
}
