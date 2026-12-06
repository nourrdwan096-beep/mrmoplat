/**
 * Cryptographically Secure Pseudo-Random Number Generation (CSPRNG) utilities.
 * Safe across Node.js Server Actions, Edge Middleware, and modern Browsers.
 */

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  throw new Error('Cryptographic random generator is unavailable in this runtime.');
}

/**
 * Rejection-sampling unbiased uniform random integer in [min, maxInclusive].
 */
export function secureRandomInt(min: number, maxInclusive: number): number {
  const low = Math.ceil(min);
  const high = Math.floor(maxInclusive);
  if (high < low) {
    throw new Error('Invalid secureRandomInt bounds');
  }
  const range = high - low + 1;
  if (range <= 1) return low;

  const maxUnbiased = Math.floor(0xffffffff / range) * range;
  const buf = new Uint32Array(1);
  while (true) {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(buf);
    } else {
      throw new Error('Cryptographic random generator is unavailable.');
    }
    if (buf[0] < maxUnbiased) {
      return low + (buf[0] % range);
    }
  }
}

export function secureRandomDigits(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String(secureRandomInt(0, 9));
  }
  return out;
}

const DEFAULT_ALPHANUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function secureRandomString(length: number, alphabet: string = DEFAULT_ALPHANUM): string {
  if (!alphabet || alphabet.length === 0) {
    throw new Error('Alphabet cannot be empty');
  }
  let result = '';
  for (let i = 0; i < length; i++) {
    result += alphabet[secureRandomInt(0, alphabet.length - 1)];
  }
  return result;
}

export function secureRandomHex(byteLength = 16): string {
  const bytes = getRandomBytes(byteLength);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function secureUuid(): string {
  if (typeof globalThis !== 'undefined' && typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = getRandomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
