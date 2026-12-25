export interface BackupValidationPayload {
  version?: number;
  categories?: unknown[];
  transactions?: Array<Record<string, any>>;
  workspaces?: Array<Record<string, any>>;
  accounts?: Array<Record<string, any>>;
  khataPeople?: Array<Record<string, any>>;
  khataEntries?: Array<Record<string, any>>;
  splitExpenses?: Array<Record<string, any>>;
  repaymentAllocations?: Array<Record<string, any>>;
}

export interface BackupValidationResult {
  needsHistoricalReconciliation: boolean;
}

/**
 * Pure structural and financial consistency validator for backup snapshots.
 * Rejects overallocated repayments, missing obligations, mismatched friends,
 * invalid workspaces, and invalid repayment source directions before any DB write.
 */
export function validateBackupSnapshot(
  payload: BackupValidationPayload
): BackupValidationResult {
  if (!payload || !Array.isArray(payload.categories) || !Array.isArray(payload.transactions)) {
    throw new Error('Invalid backup file format.');
  }

  const workspaceIds = new Set<number>([1]);
  for (const w of payload.workspaces ?? []) {
    if (typeof w.id === 'number') workspaceIds.add(w.id);
  }

  for (const a of payload.accounts ?? []) {
    const wsId = a.workspaceId ?? a.workspace_id;
    if (typeof wsId === 'number' && !workspaceIds.has(wsId)) {
      throw new Error(`Account "${a.name ?? a.id}" references missing workspace ${wsId}.`);
    }
  }

  const peopleById = new Map<number, Record<string, any>>();
  for (const kp of payload.khataPeople ?? []) {
    if (typeof kp.workspace_id === 'number' && !workspaceIds.has(kp.workspace_id)) {
      throw new Error(`Friend "${kp.name ?? kp.id}" references missing workspace ${kp.workspace_id}.`);
    }
    peopleById.set(kp.id, kp);
  }

  const splitsById = new Map<number, Record<string, any>>();
  for (const se of payload.splitExpenses ?? []) {
    if (typeof se.workspace_id === 'number' && !workspaceIds.has(se.workspace_id)) {
      throw new Error(`Split "${se.title ?? se.id}" references missing workspace ${se.workspace_id}.`);
    }
    splitsById.set(se.id, se);
  }

  const entriesById = new Map<number, Record<string, any>>();
  let hasRepaymentEntries = false;
  for (const ke of payload.khataEntries ?? []) {
    if (typeof ke.workspace_id === 'number' && !workspaceIds.has(ke.workspace_id)) {
      throw new Error(`Khata entry ${ke.id} references missing workspace ${ke.workspace_id}.`);
    }
    if (!peopleById.has(ke.person_id)) {
      throw new Error(`Khata entry ${ke.id} references missing friend ${ke.person_id}.`);
    }
    if (ke.direction === 'you_received') {
      hasRepaymentEntries = true;
    }
    entriesById.set(ke.id, ke);
  }

  const allocs = payload.repaymentAllocations ?? [];
  const sumByRepayment = new Map<number, number>();
  const sumBySplit = new Map<number, number>();
  const sumByObligation = new Map<number, number>();

  for (const ra of allocs) {
    if (typeof ra.workspace_id === 'number' && !workspaceIds.has(ra.workspace_id)) {
      throw new Error(`Repayment allocation ${ra.id} references missing workspace ${ra.workspace_id}.`);
    }
    const amt = ra.allocated_amount_paise;
    if (!Number.isSafeInteger(amt) || amt <= 0) {
      throw new Error(`Repayment allocation ${ra.id} has invalid amount.`);
    }
    const rep = entriesById.get(ra.repayment_id);
    if (!rep || rep.direction !== 'you_received') {
      throw new Error(`Repayment allocation ${ra.id} must reference a valid repayment receipt.`);
    }
    if (!peopleById.has(ra.person_id) || rep.person_id !== ra.person_id) {
      throw new Error(`Repayment allocation ${ra.id} friend ID does not match repayment receipt.`);
    }

    if (ra.split_expense_id != null) {
      const sp = splitsById.get(ra.split_expense_id);
      if (!sp) {
        throw new Error(`Repayment allocation ${ra.id} references missing split ${ra.split_expense_id}.`);
      }
      const nextSplitSum = (sumBySplit.get(ra.split_expense_id) ?? 0) + amt;
      if (nextSplitSum > (sp.total_paise ?? 0)) {
        throw new Error(`Cumulative allocations exceed split ${ra.split_expense_id} total.`);
      }
      sumBySplit.set(ra.split_expense_id, nextSplitSum);
    } else if (ra.khata_entry_id != null) {
      const ob = entriesById.get(ra.khata_entry_id);
      if (!ob || ob.direction !== 'you_gave' || ob.person_id !== ra.person_id) {
        throw new Error(`Repayment allocation ${ra.id} references invalid obligation ${ra.khata_entry_id}.`);
      }
      const nextObSum = (sumByObligation.get(ra.khata_entry_id) ?? 0) + amt;
      if (nextObSum > (ob.amount_paise ?? 0)) {
        throw new Error(`Cumulative allocations exceed obligation ${ra.khata_entry_id}.`);
      }
      sumByObligation.set(ra.khata_entry_id, nextObSum);
    } else {
      throw new Error(`Repayment allocation ${ra.id} is missing an obligation reference.`);
    }

    const nextRepSum = (sumByRepayment.get(ra.repayment_id) ?? 0) + amt;
    if (nextRepSum > (rep.amount_paise ?? 0)) {
      throw new Error(`Allocations exceed repayment receipt ${ra.repayment_id}.`);
    }
    sumByRepayment.set(ra.repayment_id, nextRepSum);
  }

  const needsHistoricalReconciliation =
    (payload.version ?? 1) < 3 && hasRepaymentEntries && allocs.length === 0;

  return { needsHistoricalReconciliation };
}
