import type { BusinessParty, BusinessPartyType } from '../types';

export interface ParsedPartyImportRow {
  name: string;
  partyType: BusinessPartyType;
  phone: string;
  netBalancePaise: number;
  isDuplicate: boolean;
  existingPartyId?: number;
}

export interface ImportReconciliationReport {
  totalRows: number;
  newCount: number;
  duplicateCount: number;
  invalidCount: number;
  invalidRows: Array<{ line: number; raw: string; reason: string }>;
  totalReceivablePaise: number;
  totalPayablePaise: number;
  rows: ParsedPartyImportRow[];
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseStrictRupees(rawValue: string): number | null {
  const cleaned = rawValue.trim().replace(/^₹\s*/, '').trim();
  if (!cleaned) return null;
  const plainPattern = /^-?\d+(\.\d{1,2})?$/;
  const groupedPattern = /^-?(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})(\.\d{1,2})?$/;
  if (!plainPattern.test(cleaned) && !groupedPattern.test(cleaned)) return null;
  const num = Number(cleaned.replace(/,/g, ''));
  return Number.isFinite(num) ? num : null;
}

export function parseAndReconcilePartiesCsv(
  csvText: string,
  existingParties: BusinessParty[]
): ImportReconciliationReport {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  const existingByNamePhone = new Map<string, BusinessParty>();
  for (const p of existingParties) {
    existingByNamePhone.set(`${p.name.toLowerCase()}::${p.phone}`, p);
  }
  const seenInBatch = new Set<string>();

  const rows: ParsedPartyImportRow[] = [];
  const invalidRows: Array<{ line: number; raw: string; reason: string }> = [];
  let newCount = 0;
  let duplicateCount = 0;
  let totalReceivablePaise = 0;
  let totalPayablePaise = 0;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const cols = splitCsvLine(lines[idx]);
    if (idx === 0 && cols[0]?.toLowerCase() === 'party') continue;
    if (cols.length > 5) {
      invalidRows.push({
        line: idx + 1,
        raw: lines[idx],
        reason: 'Extra comma in row (wrap names or numbers with commas in quotes)',
      });
      continue;
    }
    const name = (cols[0] ?? '').trim();
    if (!name) {
      invalidRows.push({ line: idx + 1, raw: lines[idx], reason: 'Missing party name' });
      continue;
    }

    const rawType = (cols[1] ?? '').trim().toLowerCase();
    if (rawType !== '' && rawType !== 'customer' && rawType !== 'supplier' && rawType !== 'both') {
      invalidRows.push({
        line: idx + 1,
        raw: lines[idx],
        reason: `Unsupported party type "${cols[1]}"`,
      });
      continue;
    }
    const partyType: BusinessPartyType =
      rawType === 'supplier' ? 'supplier' : rawType === 'both' ? 'both' : 'customer';
    const phone = (cols[2] ?? '').trim();
    const rawDir = (cols[3] ?? '').trim().toLowerCase();
    const isReceivable =
      rawDir === 'receivable' ||
      rawDir === 'receive' ||
      rawDir === 'credit' ||
      rawDir === 'udhaar' ||
      rawDir === 'you will receive';
    const isPayable =
      rawDir === 'payable' ||
      rawDir === 'pay' ||
      rawDir === 'debit' ||
      rawDir === 'you will pay';
    const isSettled = rawDir === 'settled' || rawDir === '0';
    if (!isReceivable && !isPayable && !isSettled) {
      invalidRows.push({
        line: idx + 1,
        raw: lines[idx],
        reason: `Unsupported direction "${cols[3] ?? ''}" (use Receivable or Payable)`,
      });
      continue;
    }

    const amtRupees = parseStrictRupees(cols[4] ?? '');
    if (amtRupees === null || amtRupees < 0) {
      invalidRows.push({
        line: idx + 1,
        raw: lines[idx],
        reason: `Invalid amount "${cols[4] ?? ''}"`,
      });
      continue;
    }

    const absPaise = Math.round(Math.abs(amtRupees) * 100);
    const netBalancePaise = isPayable ? -absPaise : isSettled ? 0 : absPaise;

    const batchKey = `${name.toLowerCase()}::${phone}`;
    const match = existingByNamePhone.get(batchKey);
    const isDuplicate = Boolean(match) || seenInBatch.has(batchKey);
    seenInBatch.add(batchKey);

    if (isDuplicate) {
      duplicateCount += 1;
    } else {
      newCount += 1;
      if (netBalancePaise > 0) totalReceivablePaise += netBalancePaise;
      else if (netBalancePaise < 0) totalPayablePaise += Math.abs(netBalancePaise);
    }

    rows.push({
      name,
      partyType,
      phone,
      netBalancePaise,
      isDuplicate,
      existingPartyId: match?.id,
    });
  }

  return {
    totalRows: rows.length,
    newCount,
    duplicateCount,
    invalidCount: invalidRows.length,
    invalidRows,
    totalReceivablePaise,
    totalPayablePaise,
    rows,
  };
}
