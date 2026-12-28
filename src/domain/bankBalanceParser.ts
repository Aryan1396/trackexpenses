export interface DiscoveredBankAccount {
  bankName: string;
  maskedLast4: string;
  balancePaise: number | null;
  lastSeenDate: string;
}

const KNOWN_BANKS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\bhdfc|hdfcbk/i, name: 'HDFC Bank' },
  { pattern: /\bsbi|state bank|sbiinb|sbipsg|sbiupi/i, name: 'SBI' },
  { pattern: /\bicici|icicib/i, name: 'ICICI Bank' },
  { pattern: /\baxis|axisbk/i, name: 'Axis Bank' },
  { pattern: /\bkotak|kotakb/i, name: 'Kotak Bank' },
  { pattern: /\bpnb|punjab national|pnbsms/i, name: 'PNB' },
  { pattern: /\bbob|bank of baroda|bobtxn/i, name: 'Bank of Baroda' },
  { pattern: /\bcanara|canbnk/i, name: 'Canara Bank' },
  { pattern: /\bindusind|indusb/i, name: 'IndusInd Bank' },
  { pattern: /\bidfc|idfcfb/i, name: 'IDFC First' },
  { pattern: /\byes\s*bank|yesbnk/i, name: 'Yes Bank' },
  { pattern: /\bfederal|fedbnk/i, name: 'Federal Bank' },
];

const NOISE_SMS_RE = /\b(otp|one time password|verification code|pre-approved|loan offer|apply now|e-mandate|promo)\b/i;

export function extractAvailableBalancePaise(text: string): number | null {
  if (!text) return null;
  const match = text.match(
    /(?:avl\.?\s*bal(?:ance)?|avail\.?\s*bal(?:ance)?|available\s*bal(?:ance)?|clr\.?\s*bal(?:ance)?|bal(?:ance)?\s*(?:is|:))\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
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
  // Only match explicit bank account numbers (a/c, acct, account, savings, current) — never card/UPI ref numbers.
  const last4Match = text.match(
    /(?:\b(?:a\/c|acct|account|savings?|current)\s*(?:no\.?|number|ending(?:\s+with)?)?\s*[:\-]?\s*(?:x+|\*+|•+)?(\d{4})\b)/i
  );
  if (!bankMatch) return null;
  return {
    bankName: bankMatch.name,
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
    const bal = extractAvailableBalancePaise(combined);
    if (NOISE_SMS_RE.test(combined) && bal === null) continue;

    const hint = extractBankAccountHint(combined);
    if (!hint) continue;
    if (!hint.maskedLast4 && bal === null) continue;

    const bankLower = hint.bankName.toLowerCase();
    const lastSeenDate = item.date || new Date().toISOString().slice(0, 10);

    let targetKey = `${bankLower}::${hint.maskedLast4}`;
    if (hint.maskedLast4) {
      for (const [k, existing] of byKey.entries()) {
        if (
          existing.bankName.toLowerCase() === bankLower &&
          existing.maskedLast4 === ''
        ) {
          existing.maskedLast4 = hint.maskedLast4;
          byKey.delete(k);
          byKey.set(targetKey, existing);
          break;
        }
      }
    } else {
      // No account last-4 in this SMS: merge into an existing account of the same bank if one exists
      for (const [k, existing] of byKey.entries()) {
        if (existing.bankName.toLowerCase() === bankLower) {
          targetKey = k;
          break;
        }
      }
    }

    const existing = byKey.get(targetKey);
    if (!existing) {
      byKey.set(targetKey, {
        bankName: hint.bankName,
        maskedLast4: hint.maskedLast4,
        balancePaise: bal,
        lastSeenDate,
      });
    } else if (bal !== null) {
      existing.balancePaise = bal;
      existing.lastSeenDate = lastSeenDate;
    }
  }

  // Final per-bank cleanup: if a bank has numbered account(s), drop any weak/unnumbered entries without balance
  const all = Array.from(byKey.values());
  return all.filter((acc) => {
    const sameBank = all.filter((other) => other.bankName === acc.bankName);
    if (sameBank.length <= 1) return true;
    const hasNumberedWithBal = sameBank.some((o) => o.maskedLast4 !== '' && o.balancePaise !== null);
    if (hasNumberedWithBal && (!acc.maskedLast4 || acc.balancePaise === null)) {
      return false;
    }
    return true;
  });
}

export function isBlockedMoneyHold(text: string): boolean {
  if (!text) return false;
  const hasHold = /\b(mandate\s+(?:created|approved|request)|amount\s+blocked|blocked\s+for|lien\s+marked|ipo\s+block|funds?\s+blocked|on\s+hold|autopay\s+mandate)\b/i.test(
    text
  );
  if (!hasHold) return false;
  const hasActualDebit = /\b(debited|deducted|withdrawn|paid\s+to|sent\s+rs)\b/i.test(text);
  return !hasActualDebit;
}
