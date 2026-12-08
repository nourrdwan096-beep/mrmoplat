import 'server-only';

import crypto from 'crypto';

export interface PowChallenge {
  token: string;
  nonce: string;
  difficulty: number;
  action: string;
  exp: number;
}

export interface PowSubmission {
  token: string;
  solutionNonce: string;
}

const usedPowNonces = new Map<string, number>();
const MAX_USED_POW_KEYS = 4000;

function getPowSecret(): string {
  const envSecret =
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';
  if (envSecret.length >= 16) {
    return `mr_pow_v1:${envSecret}`;
  }
  return `mr_pow_ephemeral:${process.pid}`;
}

function pruneUsedNonces(now: number) {
  if (usedPowNonces.size < MAX_USED_POW_KEYS) return;
  for (const [k, exp] of usedPowNonces.entries()) {
    if (exp <= now) {
      usedPowNonces.delete(k);
    }
  }
  if (usedPowNonces.size >= MAX_USED_POW_KEYS) {
    let removed = 0;
    for (const k of usedPowNonces.keys()) {
      usedPowNonces.delete(k);
      removed++;
      if (removed >= 1000) break;
    }
  }
}

export function issuePowChallenge(action: string, difficulty = 10): PowChallenge {
  const cleanAction = (action || 'auth').replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'auth';
  const nonce = crypto.randomBytes(12).toString('hex');
  const exp = Date.now() + 5 * 60 * 1000;
  const clampedDiff = Math.min(14, Math.max(8, Math.floor(difficulty)));
  const payload = `${cleanAction}.${nonce}.${clampedDiff}.${exp}`;
  const sig = crypto.createHmac('sha256', getPowSecret()).update(payload).digest('hex').slice(0, 32);
  return {
    token: `${payload}.${sig}`,
    nonce,
    difficulty: clampedDiff,
    action: cleanAction,
    exp,
  };
}

function hasLeadingZeroBits(digest: Buffer, bits: number): boolean {
  const fullBytes = Math.floor(bits / 8);
  const remBits = bits % 8;
  for (let i = 0; i < fullBytes; i++) {
    if (digest[i] !== 0) return false;
  }
  if (remBits > 0) {
    const mask = 0xff << (8 - remBits);
    if ((digest[fullBytes] & mask) !== 0) return false;
  }
  return true;
}

export function verifyPowSubmission(
  submission: PowSubmission | undefined | null,
  expectedAction: string
): { valid: boolean; forged?: boolean } {
  if (!submission || typeof submission.token !== 'string' || typeof submission.solutionNonce !== 'string') {
    return { valid: false, forged: false };
  }
  const parts = submission.token.split('.');
  if (parts.length !== 5) {
    return { valid: false, forged: true };
  }
  const [action, nonce, diffStr, expStr, sig] = parts;
  const cleanAction = (expectedAction || 'auth').replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'auth';
  if (action !== cleanAction) {
    return { valid: false, forged: true };
  }
  const exp = Number(expStr);
  const diff = Number(diffStr);
  if (!Number.isFinite(exp) || !Number.isFinite(diff) || diff < 8 || diff > 16 || Date.now() > exp) {
    return { valid: false, forged: false };
  }
  const payload = `${action}.${nonce}.${diff}.${exp}`;
  const expectedSig = crypto.createHmac('sha256', getPowSecret()).update(payload).digest('hex').slice(0, 32);
  if (sig.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return { valid: false, forged: true };
  }

  const now = Date.now();
  pruneUsedNonces(now);
  const replayKey = `${nonce}:${submission.solutionNonce.slice(0, 24)}`;
  if (usedPowNonces.has(replayKey)) {
    return { valid: false, forged: true };
  }

  const digest = crypto
    .createHash('sha256')
    .update(`${nonce}:${submission.solutionNonce.slice(0, 48)}`)
    .digest();

  if (!hasLeadingZeroBits(digest, diff)) {
    return { valid: false, forged: true };
  }

  usedPowNonces.set(replayKey, exp);
  return { valid: true };
}
