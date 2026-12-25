export type MandateStatus = 'blocked' | 'allotted' | 'released';
export type LotOrigin = 'ipo' | 'market';

export interface InvestmentLotLike {
  id: number;
  symbol: string;
  broker: string;
  origin: LotOrigin;
  totalUnits: number;
  remainingUnits: number;
  totalCostPaise: number;
  remainingCostPaise: number;
  feesPaise: number;
  tradeDate: string;
}

export interface InvestmentMandateLike {
  id: number;
  symbol: string;
  broker: string;
  blockedPaise: number;
  allottedPaise: number;
  status: MandateStatus;
}

export interface InvestmentDisposalLike {
  id: number;
  lotId: number;
  symbol: string;
  unitsSold: number;
  grossProceedsPaise: number;
  sellFeesPaise: number;
  netProceedsPaise: number;
  costReleasedPaise: number;
  realisedGainPaise: number;
  tradeDate: string;
}

export interface LotDisposalAllocation {
  lotId: number;
  unitsSold: number;
  costReleasedPaise: number;
  newRemainingUnits: number;
  newRemainingCostPaise: number;
}

export interface SaleCalculationResult {
  unitsSold: number;
  grossProceedsPaise: number;
  sellFeesPaise: number;
  netProceedsPaise: number;
  costReleasedPaise: number;
  realisedGainPaise: number;
  allocations: LotDisposalAllocation[];
}

/**
 * Computes proportional cost basis release and realised gain/loss across lots
 * in FIFO order (or pre-ordered selected lots). Releases exact remaining cost
 * on final disposal of a lot so fractional paise never drift.
 */
export function calculateLotDisposal(input: {
  lots: InvestmentLotLike[];
  symbol?: string;
  broker?: string;
  unitsToSell: number;
  grossProceedsPaise: number;
  sellFeesPaise?: number;
}): SaleCalculationResult {
  const unitsToSell = Math.round(input.unitsToSell * 10000) / 10000;
  const grossProceedsPaise = Math.round(input.grossProceedsPaise);
  const sellFeesPaise = Math.max(0, Math.round(input.sellFeesPaise ?? 0));

  if (!Number.isFinite(unitsToSell) || unitsToSell <= 0) {
    throw new Error('Units to sell must be greater than 0.');
  }
  if (!Number.isFinite(grossProceedsPaise) || grossProceedsPaise <= 0) {
    throw new Error('Gross proceeds must be greater than 0.');
  }

  const targetSymbol = input.symbol?.trim().toUpperCase();
  const targetBroker = input.broker?.trim().toLowerCase();

  // Filter by symbol & broker when provided, and sort FIFO by tradeDate then lot id.
  const eligibleLots = input.lots
    .filter((l) => {
      if (l.remainingUnits <= 0) return false;
      if (targetSymbol && l.symbol.trim().toUpperCase() !== targetSymbol) return false;
      if (targetBroker && l.broker.trim().toLowerCase() !== targetBroker) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const dateCmp = a.tradeDate.localeCompare(b.tradeDate);
      return dateCmp !== 0 ? dateCmp : a.id - b.id;
    });

  const availableUnits =
    Math.round(
      eligibleLots.reduce((sum, lot) => sum + Math.max(0, lot.remainingUnits), 0) * 10000
    ) / 10000;
  if (unitsToSell > availableUnits) {
    throw new Error(`Cannot sell ${unitsToSell} units; only ${availableUnits} available.`);
  }

  let remainingToSell = unitsToSell;
  let totalCostReleased = 0;
  const allocations: LotDisposalAllocation[] = [];

  for (const lot of eligibleLots) {
    if (remainingToSell <= 0) break;
    const avail = Math.round(lot.remainingUnits * 10000) / 10000;
    if (avail <= 0) continue;

    const take = Math.min(avail, remainingToSell);
    const newRemainingUnits = Math.max(0, Math.round((avail - take) * 10000) / 10000);

    // On full disposal of the lot, release exact remaining cost to prevent rounding residue.
    const costReleased =
      newRemainingUnits === 0
        ? Math.round(lot.remainingCostPaise)
        : Math.round((lot.remainingCostPaise * take) / avail);

    const newRemainingCostPaise = Math.max(
      0,
      Math.round(lot.remainingCostPaise) - costReleased
    );

    allocations.push({
      lotId: lot.id,
      unitsSold: take,
      costReleasedPaise: costReleased,
      newRemainingUnits,
      newRemainingCostPaise,
    });

    totalCostReleased += costReleased;
    remainingToSell = Math.max(0, Math.round((remainingToSell - take) * 10000) / 10000);
  }

  const netProceedsPaise = grossProceedsPaise - sellFeesPaise;
  const realisedGainPaise = netProceedsPaise - totalCostReleased;

  return {
    unitsSold: unitsToSell,
    grossProceedsPaise,
    sellFeesPaise,
    netProceedsPaise,
    costReleasedPaise: totalCostReleased,
    realisedGainPaise,
    allocations,
  };
}

export interface PortfolioSummary {
  totalInvestedCostPaise: number;
  activeBlockedPaise: number;
  brokerCashPaise: number;
  realisedGainPaise: number;
  activeUnits: number;
}

export function summarizePortfolio(input: {
  lots: InvestmentLotLike[];
  mandates: InvestmentMandateLike[];
  disposals: InvestmentDisposalLike[];
  brokerCashPaise: number;
}): PortfolioSummary {
  const totalInvestedCostPaise = input.lots.reduce(
    (sum, lot) => sum + (lot.remainingUnits > 0 ? Math.round(lot.remainingCostPaise) : 0),
    0
  );
  const activeUnits =
    Math.round(
      input.lots.reduce((sum, lot) => sum + Math.max(0, lot.remainingUnits), 0) * 10000
    ) / 10000;
  const activeBlockedPaise = input.mandates.reduce(
    (sum, m) => sum + (m.status === 'blocked' ? Math.round(m.blockedPaise) : 0),
    0
  );
  const realisedGainPaise = input.disposals.reduce(
    (sum, d) => sum + Math.round(d.realisedGainPaise),
    0
  );

  return {
    totalInvestedCostPaise,
    activeBlockedPaise,
    brokerCashPaise: Math.round(input.brokerCashPaise),
    realisedGainPaise,
    activeUnits,
  };
}
