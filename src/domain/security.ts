/**
 * Deterministic salted PIN hashing for local App PIN lock verification.
 */
export function hashAppPin(pin: string, salt = 'tracker_pin_v1'): string {
  const clean = pin.trim();
  if (!clean) return '';
  const input = `${salt}:${clean}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function verifyAppPin(pin: string, storedHash: string): boolean {
  if (!storedHash) return true;
  return hashAppPin(pin) === storedHash;
}
