const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'support',
  'tracker',
  'system',
  'help',
  'null',
  'undefined',
  'you',
  'me',
  'root',
  'staff',
  'official',
]);

export interface NormalizedHandleResult {
  ok: boolean;
  handle: string;
  error?: string;
}

/**
 * Normalizes and validates a Tracker @handle:
 * lowercase ASCII 3–24 chars ([a-z0-9_]), non-reserved.
 */
export function normalizeHandle(raw: string): NormalizedHandleResult {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!cleaned) {
    return { ok: false, handle: '', error: 'Handle cannot be empty.' };
  }
  if (cleaned.length < 3 || cleaned.length > 24) {
    return { ok: false, handle: cleaned, error: 'Handle must be 3 to 24 characters.' };
  }
  if (!/^[a-z0-9_]+$/.test(cleaned)) {
    return {
      ok: false,
      handle: cleaned,
      error: 'Use only lowercase letters, numbers, and underscores.',
    };
  }
  if (RESERVED_HANDLES.has(cleaned)) {
    return { ok: false, handle: cleaned, error: 'That handle is reserved.' };
  }
  return { ok: true, handle: cleaned };
}

export function isValidPublicCode(raw: string): boolean {
  const digits = raw.replace(/\s+/g, '');
  return /^[1-9]\d{7}$/.test(digits);
}

export function formatPublicCode(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length !== 8) return raw.trim();
  return `${digits.slice(0, 4)} ${digits.slice(4)}`;
}

export function generatePublicCode(): string {
  const first = 1 + Math.floor(Math.random() * 9);
  const rest = Math.floor(Math.random() * 10_000_000)
    .toString()
    .padStart(7, '0');
  return `${first}${rest}`;
}

export type ParsedIdentityScan =
  | { kind: 'tracker_handle'; handle: string }
  | { kind: 'tracker_code'; publicCode: string }
  | { kind: 'upi_rejected'; message: string }
  | { kind: 'invalid'; message: string };

/**
 * Parses a Tracker profile QR, deep link, @handle, or 8-digit public ID.
 * Explicitly rejects UPI payment QRs so they never trigger payment or friend actions.
 */
export function parseTrackerQrOrLink(raw: string): ParsedIdentityScan {
  const text = raw.trim();
  if (!text) {
    return { kind: 'invalid', message: 'Enter a @handle, 8-digit ID, or Tracker link.' };
  }
  if (/^upi:\/\//i.test(text) || /pa=[a-z0-9.\-_]+@[a-z0-9]+/i.test(text)) {
    return {
      kind: 'upi_rejected',
      message: 'UPI payment QRs cannot be added as Tracker friends.',
    };
  }

  // Match https://tracker.app/u/@handle or tracker://u/58261409
  if (/^https?:\/\//i.test(text) || /^tracker:\/\//i.test(text)) {
    const urlMatch = text.match(/^(https?:\/\/([^/]+)|tracker:\/\/u)\/([^/?#]+)/i);
    if (!urlMatch) {
      return { kind: 'invalid', message: 'Invalid Tracker profile link.' };
    }
    if (/^https?:\/\//i.test(text)) {
      const host = (urlMatch[2] || '').toLowerCase();
      if (host !== 'tracker.app' && host !== 'www.tracker.app') {
        return { kind: 'invalid', message: 'Unsupported profile link domain.' };
      }
      if (!/\/u\/[^/?#]+/i.test(text)) {
        return { kind: 'invalid', message: 'Invalid Tracker profile path.' };
      }
    }
    let decoded = '';
    try {
      const rawSeg = /^tracker:\/\//i.test(text)
        ? urlMatch[3]
        : text.replace(/^https?:\/\/[^/]+\/u\//i, '').split(/[?#]/)[0];
      decoded = decodeURIComponent(rawSeg);
    } catch {
      return { kind: 'invalid', message: 'Malformed encoding in Tracker profile link.' };
    }
    if (!decoded) {
      return { kind: 'invalid', message: 'Missing handle or code in Tracker profile link.' };
    }
    return parseTrackerQrOrLink(decoded);
  }

  const token = text;

  const digitsOnly = token.replace(/\s+/g, '');
  if (/^\d{8}$/.test(digitsOnly)) {
    if (!isValidPublicCode(digitsOnly)) {
      return { kind: 'invalid', message: 'Tracker ID must be 8 digits (cannot start with 0).' };
    }
    return { kind: 'tracker_code', publicCode: digitsOnly };
  }

  if (token.startsWith('@') || /^[a-zA-Z0-9_]{3,24}$/.test(token)) {
    const norm = normalizeHandle(token);
    if (!norm.ok) {
      return { kind: 'invalid', message: norm.error ?? 'Invalid handle.' };
    }
    return { kind: 'tracker_handle', handle: norm.handle };
  }

  return {
    kind: 'invalid',
    message: 'Unrecognized Tracker ID. Enter @handle or 8-digit code.',
  };
}

export function buildShareInviteMessage(input: {
  inviterName: string;
  handle?: string;
  publicCode?: string;
  contextLabel?: string;
}): string {
  const name = input.inviterName.trim() || 'A friend';
  const handlePart = input.handle ? `@${input.handle}` : '';
  const codePart = input.publicCode ? `ID: ${formatPublicCode(input.publicCode)}` : '';
  const idParts = [handlePart, codePart].filter(Boolean).join(' • ');
  const targetUrl = input.handle
    ? `https://tracker.app/u/@${input.handle}`
    : input.publicCode
    ? `https://tracker.app/u/${input.publicCode.replace(/\s+/g, '')}`
    : 'https://tracker.app';

  if (input.contextLabel) {
    return `${name} invited you to review "${input.contextLabel}" in Tracker.\n${
      idParts ? `${idParts}\n` : ''
    }${targetUrl}`;
  }
  return `Connect with ${name} on Tracker${idParts ? ` (${idParts})` : ''}.\n${targetUrl}`;
}
