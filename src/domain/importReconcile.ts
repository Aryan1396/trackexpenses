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

  const rows: ParsedPartyImportRow[] = [];
  let newCount = 0;
  let duplicateCount = 0;
  let totalReceivablePaise = 0;
  let totalPayablePaise = 0;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const cols = splitCsvLine(lines[idx]);
    if (idx === 0 && cols[0]?.toLowerCase() === 'party') continue;
    const name = (cols[0] ?? '').trim();
    if (!name) continue;

    const rawType = (cols[1] ?? 'customer').toLowerCase();
    const partyType: BusinessPartyType =
      rawType === 'supplier' ? 'supplier' : rawType === 'both' ? 'both' : 'customer';
    const phone = (cols[2] ?? '').trim();
    const rawDir = (cols[3] ?? 'receivable').toLowerCase();
    const amtRupees = parseFloat((cols[4] ?? '0').replace(/[^0-9.-]/g, '')) || 0;
    const absPaise = Math.round(Math.abs(amtRupees) * 100);
    const netBalancePaise =
      rawDir.includes('pay') ? -absPaise : rawDir.includes('settle') ? 0 : absPaise;

    if (netBalancePaise > 0) totalReceivablePaise += netBalancePaise;
    else if (netBalancePaise < 0) totalPayablePaise += Math.abs(netBalancePaise);

    const match = existingByNamePhone.get(`${name.toLowerCase()}::${phone}`);
    const isDuplicate = Boolean(match);
    if (isDuplicate) duplicateCount += 1;
    else newCount += 1;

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
    totalReceivablePaise,
    totalPayablePaise,
    rows,
  };
}
