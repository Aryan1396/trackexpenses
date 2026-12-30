import { normalizePhoneE164, splitE164Phone } from '../domain/phone';

export const PHONE_EMAIL_CLIENT_ID =
  process.env.EXPO_PUBLIC_PHONE_EMAIL_CLIENT_ID?.trim() || '17569746774033246065';

export const PHONE_EMAIL_API_KEY =
  process.env.EXPO_PUBLIC_PHONE_EMAIL_API_KEY?.trim() || '6yEW7l7u2q6mGPY6UntB482t35M5q4yE';

export function isPhoneEmailConfigured(): boolean {
  return PHONE_EMAIL_CLIENT_ID.length > 0 && PHONE_EMAIL_API_KEY.length > 0;
}

function toBase64Ascii(str: string): string {
  if (typeof btoa === 'function') {
    return btoa(str);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let output = '';
  for (let i = 0; i < str.length; i += 3) {
    const c1 = str.charCodeAt(i);
    const c2 = i + 1 < str.length ? str.charCodeAt(i + 1) : NaN;
    const c3 = i + 2 < str.length ? str.charCodeAt(i + 2) : NaN;
    const e1 = c1 >> 2;
    const e2 = ((c1 & 3) << 4) | (Number.isNaN(c2) ? 0 : c2 >> 4);
    const e3 = Number.isNaN(c2) ? 64 : ((c2 & 15) << 2) | (Number.isNaN(c3) ? 0 : c3 >> 6);
    const e4 = Number.isNaN(c3) ? 64 : c3 & 63;
    output += chars[e1] + chars[e2] + chars[e3] + chars[e4];
  }
  return output;
}

export async function sendCustomPhoneEmailOtp(
  countryCode: string,
  phoneNo: string
): Promise<{ otpCode: string; phoneE164: string }> {
  const cc = countryCode.startsWith('+') ? countryCode : `+${countryCode}`;
  const digits = phoneNo.replace(/\D/g, '');
  const phoneE164 = normalizePhoneE164(digits, cc) || `${cc}${digits}`;
  const otpCode = String(Math.floor(100000 + Math.random() * 900000));
  const msg = `Your Tracker verification code is ${otpCode}. Do not share it with anyone.`;

  const resp = await fetch('https://api.phone.email/v1/sendmail', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: PHONE_EMAIL_API_KEY,
      fromCountryCode: cc,
      fromPhoneNo: digits,
      toCountrycode: cc,
      toPhoneNo: digits,
      subject: `Tracker OTP - ${otpCode}`,
      tinyFlag: true,
      messageBody: toBase64Ascii(msg),
    }),
  });

  const data = (await resp.json().catch(() => ({}))) as Record<string, any>;
  if (!resp.ok || data?.responseCode === 400 || data?.status === 'error') {
    throw new Error(
      data?.message || data?.error || `Failed to send OTP (${resp.status}).`
    );
  }
  return { otpCode, phoneE164 };
}

export function buildPhoneEmailAuthUrl(
  deviceId: string,
  countryCode?: string,
  phoneNo?: string
): string {
  const safeClient = encodeURIComponent(PHONE_EMAIL_CLIENT_ID);
  const safeDevice = encodeURIComponent(deviceId || 'tracker-android');
  let url = `https://auth.phone.email/log-in?client_id=${safeClient}&auth_type=4&device=${safeDevice}`;
  if (countryCode && phoneNo) {
    const cc = countryCode.startsWith('+') ? countryCode : `+${countryCode}`;
    const digits = phoneNo.replace(/\D/g, '');
    if (digits.length >= 6) {
      url += `&countrycode=${encodeURIComponent(cc)}&phone_no=${encodeURIComponent(digits)}`;
    }
  }
  return url;
}

export interface VerifiedPhoneEmailResult {
  phoneE164: string;
  countryCode: string;
  localDigits: string;
  rawToken?: string;
  userJsonUrl?: string;
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const b64 = normalized + pad;
  if (typeof atob === 'function') {
    return atob(b64);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let out = '';
  for (let i = 0; i < b64.length; i += 4) {
    const e1 = chars.indexOf(b64[i]);
    const e2 = chars.indexOf(b64[i + 1]);
    const e3 = chars.indexOf(b64[i + 2]);
    const e4 = chars.indexOf(b64[i + 3]);
    out += String.fromCharCode((e1 << 2) | (e2 >> 4));
    if (e3 !== 64 && e3 !== -1) out += String.fromCharCode(((e2 & 15) << 4) | (e3 >> 2));
    if (e4 !== 64 && e4 !== -1) out += String.fromCharCode(((e3 & 3) << 6) | e4);
  }
  return out;
}

function extractPhoneFromObject(obj: Record<string, any>): VerifiedPhoneEmailResult | null {
  const rawCountry = String(
    obj.user_country_code ?? obj.country_code ?? obj.countryCode ?? ''
  ).trim();
  const rawPhone = String(
    obj.user_phone_number ?? obj.phone_no ?? obj.phone_number ?? obj.phone ?? ''
  ).trim();

  if (!rawPhone) return null;
  const combined = rawCountry
    ? `${rawCountry.startsWith('+') ? rawCountry : `+${rawCountry}`}${rawPhone.replace(/\D+/g, '')}`
    : rawPhone;
  const parsed = splitE164Phone(combined);
  const phoneE164 = normalizePhoneE164(parsed.localDigits, parsed.countryCode);
  if (!phoneE164) return null;
  return {
    phoneE164,
    countryCode: parsed.countryCode,
    localDigits: parsed.localDigits,
  };
}

export async function resolvePhoneEmailPayload(
  rawData: string
): Promise<VerifiedPhoneEmailResult | null> {
  const trimmed = (rawData || '').trim();
  if (!trimmed) return null;

  // 1. Direct JSON payload from WebView postMessage
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed.user_json_url === 'string' && parsed.user_json_url.startsWith('https://')) {
        const res = await fetch(parsed.user_json_url);
        if (res.ok) {
          const json = await res.json();
          const extracted = extractPhoneFromObject(json);
          if (extracted) {
            return { ...extracted, userJsonUrl: parsed.user_json_url };
          }
        }
      }
      const direct = extractPhoneFromObject(parsed);
      if (direct) return direct;
    } catch {
      // fall through
    }
  }

  // 2. Direct user_json_url string
  if (trimmed.startsWith('https://user.phone.email/')) {
    try {
      const res = await fetch(trimmed);
      if (res.ok) {
        const json = await res.json();
        const extracted = extractPhoneFromObject(json);
        if (extracted) {
          return { ...extracted, userJsonUrl: trimmed };
        }
      }
    } catch {
      // fall through
    }
  }

  // 3. Encoded JWT (header.payload.signature)
  const parts = trimmed.split('.');
  if (parts.length === 3) {
    try {
      const payloadJson = JSON.parse(decodeBase64Url(parts[1]));
      const extracted = extractPhoneFromObject(payloadJson);
      if (extracted) {
        return { ...extracted, rawToken: trimmed };
      }
    } catch {
      // ignore invalid JWT
    }
  }

  return null;
}
