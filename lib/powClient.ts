'use client';

export interface ClientPowProof {
  token: string;
  solutionNonce: string;
}

function hasLeadingZeroBitsUint8(bytes: Uint8Array, bits: number): boolean {
  const fullBytes = Math.floor(bits / 8);
  const remBits = bits % 8;
  for (let i = 0; i < fullBytes; i++) {
    if (bytes[i] !== 0) return false;
  }
  if (remBits > 0) {
    const mask = (0xff << (8 - remBits)) & 0xff;
    if ((bytes[fullBytes] & mask) !== 0) return false;
  }
  return true;
}

/**
 * Solves an invisible lightweight SHA-256 Proof-of-Work challenge in ~10-35ms in browser WebCrypto.
 * Adds near-zero latency for humans while stalling automated script-based floods.
 */
export async function solveInvisiblePow(action: string): Promise<ClientPowProof | null> {
  if (typeof window === 'undefined' || !globalThis.crypto?.subtle) {
    return null;
  }
  try {
    const res = await fetch(`/api/security/challenge?action=${encodeURIComponent(action)}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) return null;
    const challenge = await res.json();
    if (!challenge?.token || !challenge?.nonce || !challenge?.difficulty) {
      return null;
    }

    const enc = new TextEncoder();
    const diff = Math.min(12, Math.max(8, Number(challenge.difficulty) || 10));
    const nonce = String(challenge.nonce);
    const startMs = performance.now();

    for (let counter = 0; counter < 65000; counter++) {
      const candidate = counter.toString(36);
      const data = enc.encode(`${nonce}:${candidate}`);
      const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', data);
      if (hasLeadingZeroBitsUint8(new Uint8Array(hashBuf), diff)) {
        return {
          token: String(challenge.token),
          solutionNonce: candidate,
        };
      }
      if (counter % 600 === 599 && performance.now() - startMs > 1200) {
        break;
      }
    }
    return null;
  } catch {
    return null;
  }
}
