export interface DiscoveredBankAccount {
  bankName: string;
  maskedLast4: string;
  balancePaise: number | null;
  lastSeenDate: string;
}

const KNOWN_BANKS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\bhdfc\b/i, name: 'HDFC Bank' },
  { pattern: /\bsbi\b|state bank/i, name: 'SBI' },
  { pattern: /\bicici\b/i, name: 'ICICI Bank' },
  { pattern: /\baxis\b/i, name: 'Axis Bank' },
  { pattern: /\bkotak\b/i, name: 'Kotak Bank' },
  { pattern: /\bpnb\b|punjab national/i, name: 'PNB' },
  { pattern: /\bbob\b|bank of baroda/i, name: 'Bank of Baroda' },
  { pattern: /\bcanara\b/i, name: 'Canara Bank' },
  { pattern: /\bindusind\b/i, name: 'IndusInd Bank' },
  { pattern: /\bidfc\b/i, name: 'IDFC First' },
  { pattern: /\byes\s*bank\b/i, name: 'Yes Bank' },
  { pattern: /\bfederal\b/i, name: 'Federal Bank' },
];

export function extractAvailableBalancePaise(text: string): number | null {
  if (!text) return null;
  const match = text.match(
    /(?:avl\.?\s*bal(?:ance)?|avail\.?\s*bal(?:ance)?|available\s*bal(?:ance)?|bal(?:ance)?\s*(?:is|:))\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (!match || !match[1]) return null;
  const cleaned = match[1].replace(/,/g, '');
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val < 0) return null;
  return Math.round(val * 100);
}

export function extractBankAccountHint(
  text: string
): { bankName: string; maskedLast4: string } | null {
  if (!text) return null;
  const bankMatch = KNOWN_BANKS.find((b) => b.pattern.test(text));
  const last4Match = text.match(
    /(?:a\/c|acct|account|card|xx|\*{2,}|•{2,})\s*(?:no\.?\s*)?(?:xx|\*+|•+)?(\d{4})\b/i
  );
  if (!bankMatch && !last4Match) return null;
  return {
    bankName: bankMatch?.name ?? 'Bank Account',
    maskedLast4: last4Match?.[1] ?? '',
  };
}

export function discoverAccountsFromMessages(
  items: Array<{ note?: string; merchantHint?: string; date?: string }>
): DiscoveredBankAccount[] {
  const byKey = new Map<string, DiscoveredBankAccount>();

  for (const item of items) {
    const combined = `${item.note ?? ''} ${item.merchantHint ?? ''}`.trim();
    if (!combined) continue;
    const hint = extractBankAccountHint(combined);
    if (!hint) continue;

    const key = `${hint.bankName.toLowerCase()}::${hint.maskedLast4}`;
    const bal = extractAvailableBalancePaise(combined);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        bankName: hint.bankName,
        maskedLast4: hint.maskedLast4,
        balancePaise: bal,
        lastSeenDate: item.date || new Date().toISOString().slice(0, 10),
      });
    } else if (bal !== null) {
      existing.balancePaise = bal;
      if (item.date) existing.lastSeenDate = item.date;
    }
  }

  return Array.from(byKey.values());
}
