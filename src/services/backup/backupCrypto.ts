import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

export interface EncryptedBackupEnvelope {
  encrypted: true;
  alg: 'xchacha20poly1305-pbkdf2-sha256';
  v: 1;
  salt: string;
  nonce: string;
  ciphertext: string;
  exportedAt: string;
}

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < length; i += 1) {
    out[i] = Math.floor(Math.random() * 256);
  }
  return out;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? B64_CHARS[b2 & 63] : '=';
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((clean.length * 3) / 4 - pad);
  let j = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = B64_CHARS.indexOf(clean[i + 2]);
    const c3 = B64_CHARS.indexOf(clean[i + 3]);
    out[j++] = (c0 << 2) | (c1 >> 4);
    if (clean[i + 2] !== '=') out[j++] = ((c1 & 15) << 4) | (c2 >> 2);
    if (clean[i + 3] !== '=') out[j++] = ((c2 & 3) << 6) | c3;
  }
  return out;
}

function deriveKey(passphrase: string, salt: Uint8Array): Uint8Array {
  return pbkdf2(sha256, TEXT_ENCODER.encode(passphrase), salt, {
    c: 10_000,
    dkLen: 32,
  });
}

export function isEncryptedBackupEnvelope(obj: unknown): obj is EncryptedBackupEnvelope {
  if (!obj || typeof obj !== 'object') return false;
  const candidate = obj as Partial<EncryptedBackupEnvelope>;
  return (
    candidate.encrypted === true &&
    candidate.alg === 'xchacha20poly1305-pbkdf2-sha256' &&
    typeof candidate.salt === 'string' &&
    typeof candidate.nonce === 'string' &&
    typeof candidate.ciphertext === 'string'
  );
}

export function encryptBackupPayload(
  plaintextJson: string,
  passphrase: string,
  exportedAt = new Date().toISOString()
): EncryptedBackupEnvelope {
  const salt = randomBytes(16);
  const nonce = randomBytes(24);
  const key = deriveKey(passphrase, salt);
  const cipher = xchacha20poly1305(key, nonce);
  const ciphertext = cipher.encrypt(TEXT_ENCODER.encode(plaintextJson));

  return {
    encrypted: true,
    alg: 'xchacha20poly1305-pbkdf2-sha256',
    v: 1,
    salt: bytesToBase64(salt),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
    exportedAt,
  };
}

export function decryptBackupPayload(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): string {
  const salt = base64ToBytes(envelope.salt);
  const nonce = base64ToBytes(envelope.nonce);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const key = deriveKey(passphrase, salt);
  const cipher = xchacha20poly1305(key, nonce);
  const plainBytes = cipher.decrypt(ciphertext);
  return TEXT_DECODER.decode(plainBytes);
}
