export const percent = (v: number) => `${Math.round(v * 100)}%`;

/** A difference between two pass rates, in percentage points. */
export function points(v: number): string {
  const n = Math.round(v * 100);
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
}

/** null means the entry ran on a Claude subscription, which has no price per run. */
export function usd(v: number | null): string {
  if (v === null) return 'Claude plan';
  return `$${v.toFixed(v < 10 ? 3 : 2)}`;
}

export function duration(seconds: number): string {
  const s = Math.round(seconds);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

export const integer = (v: number) => Math.round(v).toLocaleString('en-US');

export const plural = (n: number, one: string, many = `${one}s`) => `${integer(n)} ${n === 1 ? one : many}`;

export function list(items: string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

export function date(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}
