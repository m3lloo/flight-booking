/** Small helpers shared by the results pages. */

/** Rounds up to a tidy step so a price cap reads as a round number. */
function niceCeil(n: number): number {
  const step = n < 1000 ? 100 : n < 10000 ? 500 : 1000;
  return Math.ceil(n / step) * step;
}

/**
 * Price caps drawn from the data: up to three round numbers under the dearest offer.
 * Returns an empty list when every offer costs the same (a cap would not narrow anything).
 */
export function priceCaps(prices: number[]): number[] {
  if (prices.length < 2) return [];
  const sorted = [...prices].sort((a, b) => a - b);
  const max = sorted[sorted.length - 1];
  if (sorted[0] === max) return [];
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
  const caps = [at(0.25), at(0.5), at(0.75)].map(niceCeil).filter((c) => c < max && c >= sorted[0]);
  return Array.from(new Set(caps)).sort((a, b) => a - b);
}

/** Distinct values by how often they occur, most common first. */
export function tally(values: string[]): string[] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v);
}

/** "2 hours", "2.5 hours", "1 hour". */
export function hoursLabel(h: number): string {
  const text = Number.isInteger(h) ? String(h) : h.toFixed(1);
  return `${text} ${h === 1 ? "hour" : "hours"}`;
}

export function toggle<T>(set: ReadonlySet<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}
