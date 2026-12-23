/**
 * Integer paise monetary utilities to eliminate floating-point drift.
 * ₹10.00 = 1000 paise, ₹100.50 = 10050 paise.
 */

export function toPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? Number(rupees.replace(/,/g, '').trim()) : rupees;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function formatPaise(
  paise: number,
  currency = '₹',
  options?: { alwaysShowDecimals?: boolean }
): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const sign = safePaise < 0 ? '-' : '';
  const absPaise = Math.abs(safePaise);
  const hasRemainder = absPaise % 100 !== 0;
  const showDecimals = options?.alwaysShowDecimals || hasRemainder;
  const value = absPaise / 100;
  const formatted = value.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return `${sign}${currency}${formatted}`;
}

/**
 * Splits totalPaise equally across `count` participants using deterministic
 * remainder allocation (extra paise assigned 1-by-1 from index 0).
 * Example: 10000 paise (₹100) / 3 => [3334, 3333, 3333] (sum = 10000).
 */
export function allocateSplitPaise(totalPaise: number, count: number): number[] {
  const safeTotal = Math.round(totalPaise);
  if (count <= 0) return [];
  const sign = safeTotal < 0 ? -1 : 1;
  const absTotal = Math.abs(safeTotal);
  const base = Math.floor(absTotal / count);
  const remainder = absTotal % count;
  return Array.from({ length: count }, (_, idx) => {
    const share = base + (idx < remainder ? 1 : 0);
    return share * sign;
  });
}

/**
 * Splits totalPaise proportionally by positive weights using the largest-remainder
 * (Hamilton) method so the shares always sum exactly to totalPaise.
 */
export function allocateWeightedPaise(totalPaise: number, weights: number[]): number[] {
  const safeTotal = Math.round(totalPaise);
  if (weights.length === 0) return [];
  const cleanWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const weightSum = cleanWeights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) return allocateSplitPaise(safeTotal, weights.length);

  const sign = safeTotal < 0 ? -1 : 1;
  const absTotal = Math.abs(safeTotal);
  const raw = cleanWeights.map((w) => (absTotal * w) / weightSum);
  const floors = raw.map((v) => Math.floor(v));
  let remaining = absTotal - floors.reduce((acc, v) => acc + v, 0);

  const order = raw
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < remaining; i += 1) {
    floors[order[i % order.length].idx] += 1;
  }

  return floors.map((v) => v * sign);
}
