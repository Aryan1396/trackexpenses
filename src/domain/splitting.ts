export type SplitMethod = 'equal' | 'exact' | 'percentage' | 'shares';

function splitEqualPaise(totalPaise: number, count: number): number[] {
  const safeTotal = Math.round(totalPaise);
  if (count <= 0) return [];
  const sign = safeTotal < 0 ? -1 : 1;
  const absTotal = Math.abs(safeTotal);
  const base = Math.floor(absTotal / count);
  const remainder = absTotal % count;
  return Array.from({ length: count }, (_, idx) => (base + (idx < remainder ? 1 : 0)) * sign);
}

function splitWeightedPaise(totalPaise: number, weights: number[]): number[] {
  const safeTotal = Math.round(totalPaise);
  if (weights.length === 0) return [];
  const cleanWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const weightSum = cleanWeights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) return splitEqualPaise(safeTotal, weights.length);

  const sign = safeTotal < 0 ? -1 : 1;
  const absTotal = Math.abs(safeTotal);
  const raw = cleanWeights.map((w) => (absTotal * w) / weightSum);
  const floors = raw.map((v) => Math.floor(v));
  const remaining = absTotal - floors.reduce((acc, v) => acc + v, 0);
  const order = raw
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
  for (let i = 0; i < remaining; i += 1) {
    floors[order[i % order.length].idx] += 1;
  }
  return floors.map((v) => v * sign);
}

export interface SplitParticipantInput {
  participantId: string; // 'you' or `person:${id}`
  name: string;
  isYou: boolean;
  /** Used for exact (paise), percentage (0-100), or shares (>0). */
  value?: number;
}

export interface SplitAllocationResult {
  participantId: string;
  name: string;
  isYou: boolean;
  sharePaise: number;
}

export interface SplitExpenseBreakdown {
  totalPaise: number;
  yourExpensePaise: number;
  totalReceivablePaise: number;
  allocations: SplitAllocationResult[];
}

export function calculateSplitBreakdown(params: {
  totalPaise: number;
  method: SplitMethod;
  participants: SplitParticipantInput[];
}): SplitExpenseBreakdown {
  const totalPaise = Math.round(params.totalPaise);
  if (totalPaise <= 0) {
    throw new Error('Split total must be greater than 0.');
  }
  if (params.participants.length === 0) {
    throw new Error('Select at least one participant.');
  }

  if (
    params.method !== 'equal' &&
    params.method !== 'exact' &&
    params.method !== 'percentage' &&
    params.method !== 'shares'
  ) {
    throw new Error(`Unsupported split method: ${String(params.method)}.`);
  }

  for (const p of params.participants) {
    if (p.value !== undefined && (!Number.isFinite(p.value) || p.value < 0)) {
      throw new Error(`Split value for ${p.name} cannot be negative.`);
    }
  }

  let shares: number[] = [];
  if (params.method === 'equal') {
    shares = splitEqualPaise(totalPaise, params.participants.length);
  } else if (params.method === 'exact') {
    shares = params.participants.map((p) => {
      const raw = Number(p.value ?? 0);
      if (Math.abs(raw - Math.round(raw)) > 1e-6) {
        throw new Error(`Exact share for ${p.name} must be an integer paise amount.`);
      }
      return Math.round(raw);
    });
    const exactSum = shares.reduce((a, b) => a + b, 0);
    if (exactSum !== totalPaise) {
      throw new Error(`Exact shares (${exactSum}) must equal total (${totalPaise}).`);
    }
  } else if (params.method === 'percentage') {
    const pcts = params.participants.map((p) => Number(p.value ?? 0));
    const pctSum = Math.round(pcts.reduce((a, b) => a + b, 0) * 100) / 100;
    if (Math.abs(pctSum - 100) > 0.01) {
      throw new Error(`Percentages must total 100% (currently ${pctSum}%).`);
    }
    shares = splitWeightedPaise(totalPaise, pcts);
  } else {
    const weights = params.participants.map((p) => Number(p.value ?? 0));
    const weightSum = weights.reduce((a, b) => a + b, 0);
    if (weightSum <= 0) {
      throw new Error('Shares must be greater than 0.');
    }
    shares = splitWeightedPaise(totalPaise, weights);
  }

  const allocations: SplitAllocationResult[] = params.participants.map((p, idx) => ({
    participantId: p.participantId,
    name: p.name,
    isYou: p.isYou,
    sharePaise: shares[idx] ?? 0,
  }));

  const yourExpensePaise = allocations
    .filter((a) => a.isYou)
    .reduce((sum, a) => sum + a.sharePaise, 0);
  const totalReceivablePaise = totalPaise - yourExpensePaise;

  return {
    totalPaise,
    yourExpensePaise,
    totalReceivablePaise,
    allocations,
  };
}
