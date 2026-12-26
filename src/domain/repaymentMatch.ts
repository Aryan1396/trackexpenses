import { KhataPerson } from '../types';

export function findRepaymentCandidate(
  credit: { amountPaise: number; merchantHint?: string; note?: string },
  people: KhataPerson[]
): KhataPerson | null {
  if (credit.amountPaise <= 0) return null;
  const hay = `${credit.merchantHint ?? ''} ${credit.note ?? ''}`.toLowerCase();
  const hayDigits = hay.replace(/\D+/g, '');

  const debtors = people.filter((p) => p.netBalancePaise > 0);
  if (debtors.length === 0) return null;

  for (const person of debtors) {
    const handle = (person.handle || '').trim().toLowerCase().replace(/^@+/, '');
    if (handle.length >= 3 && hay.includes(handle)) {
      return person;
    }
    const phoneDigits = (person.phone || '').replace(/\D+/g, '');
    if (phoneDigits.length >= 6 && hayDigits.includes(phoneDigits.slice(-6))) {
      return person;
    }
    const nameWords = person.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    if (nameWords.some((w) => hay.includes(w))) {
      return person;
    }
  }
  return null;
}
