export interface CountryPhoneOption {
  code: string;
  name: string;
  flag: string;
  example: string;
  minDigits: number;
  maxDigits: number;
}

export const COUNTRY_PHONE_OPTIONS: CountryPhoneOption[] = [
  { code: '+91', name: 'India', flag: '🇮🇳', example: '98765 43210', minDigits: 10, maxDigits: 10 },
  { code: '+1', name: 'United States / Canada', flag: '🇺🇸', example: '415 555 0123', minDigits: 10, maxDigits: 10 },
  { code: '+44', name: 'United Kingdom', flag: '🇬🇧', example: '7700 900123', minDigits: 10, maxDigits: 10 },
  { code: '+971', name: 'United Arab Emirates', flag: '🇦🇪', example: '50 123 4567', minDigits: 9, maxDigits: 9 },
  { code: '+65', name: 'Singapore', flag: '🇸🇬', example: '8123 4567', minDigits: 8, maxDigits: 8 },
  { code: '+61', name: 'Australia', flag: '🇦🇺', example: '412 345 678', minDigits: 9, maxDigits: 9 },
  { code: '+49', name: 'Germany', flag: '🇩🇪', example: '151 23456789', minDigits: 10, maxDigits: 11 },
  { code: '+33', name: 'France', flag: '🇫🇷', example: '6 12 34 56 78', minDigits: 9, maxDigits: 9 },
  { code: '+81', name: 'Japan', flag: '🇯🇵', example: '90 1234 5678', minDigits: 10, maxDigits: 10 },
  { code: '+966', name: 'Saudi Arabia', flag: '🇸🇦', example: '50 123 4567', minDigits: 9, maxDigits: 9 },
  { code: '+974', name: 'Qatar', flag: '🇶🇦', example: '5512 3456', minDigits: 8, maxDigits: 8 },
  { code: '+60', name: 'Malaysia', flag: '🇲🇾', example: '12 345 6789', minDigits: 9, maxDigits: 10 },
  { code: '+977', name: 'Nepal', flag: '🇳🇵', example: '984 1234567', minDigits: 10, maxDigits: 10 },
  { code: '+880', name: 'Bangladesh', flag: '🇧🇩', example: '1712 345678', minDigits: 10, maxDigits: 10 },
  { code: '+94', name: 'Sri Lanka', flag: '🇱🇰', example: '71 234 5678', minDigits: 9, maxDigits: 9 },
];

export const COMMON_COUNTRY_CODES = ['+91', '+1', '+44', '+971', '+65', '+61'] as const;

export function getCountryPhoneOption(countryCode = '+91'): CountryPhoneOption {
  return (
    COUNTRY_PHONE_OPTIONS.find((c) => c.code === countryCode) || {
      code: countryCode || '+91',
      name: 'International',
      flag: '🌐',
      example: '98765 43210',
      minDigits: 7,
      maxDigits: 15,
    }
  );
}

export function normalizePhoneE164(raw: string, countryCode = '+91'): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    const digits = trimmed.slice(1).replace(/\D+/g, '');
    return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : '';
  }
  const digits = trimmed.replace(/\D+/g, '').replace(/^0+/, '');
  const ccDigits = countryCode.replace(/\D+/g, '') || '91';
  const rule = getCountryPhoneOption(`+${ccDigits}`);
  const localDigits =
    digits.length > rule.maxDigits && digits.startsWith(ccDigits)
      ? digits.slice(ccDigits.length)
      : digits;
  if (localDigits.length < rule.minDigits || localDigits.length > rule.maxDigits) {
    return '';
  }
  return `+${ccDigits}${localDigits}`;
}

export function formatPhoneDisplay(phone: string): string {
  if (!phone) return '';
  if (phone.startsWith('+')) return phone;
  return phone.length === 10 ? `+91 ${phone}` : phone;
}

export function splitE164Phone(raw: string): { countryCode: string; localDigits: string } {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D+/g, '').replace(/^0+/, '');
  if (!digits) return { countryCode: '+91', localDigits: '' };
  if (trimmed.startsWith('+') || digits.length > 10) {
    const sorted = [...COUNTRY_PHONE_OPTIONS].sort((a, b) => b.code.length - a.code.length);
    for (const opt of sorted) {
      const cc = opt.code.replace(/\D+/g, '');
      if (digits.startsWith(cc)) {
        return {
          countryCode: opt.code,
          localDigits: digits.slice(cc.length, cc.length + opt.maxDigits),
        };
      }
    }
  }
  return { countryCode: '+91', localDigits: digits.slice(-10) };
}
