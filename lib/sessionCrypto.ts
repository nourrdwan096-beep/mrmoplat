export const SESSION_COOKIE_NAME = 'mr_radwan_session';
export const MASTER_COOKIE_NAME = 'mr_radwan_master_session';
export const DEVICE_BAN_COOKIE_NAME = 'mr_radwan_hw_ban';

export interface SessionUserPayload {
  id: string;
  role: 'student' | 'teacher' | 'assistant' | 'super_admin';
  email: string;
  fullName: string;
  status: string;
  iat?: number;
  exp: number;
}

function getSessionSecretString(): string | null {
  const envSecret =
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';

  if (envSecret.length >= 16) {
    return `mr_radwan_sess_v1:${envSecret}`;
  }

  return null;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64Url: string): Uint8Array {
  const padded = b64Url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64Url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(): Promise<CryptoKey | null> {
  if (typeof globalThis === 'undefined' || !globalThis.crypto?.subtle) {
    return null;
  }
  const secret = getSessionSecretString();
  if (!secret) {
    return null;
  }
  const enc = new TextEncoder();
  return globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signSessionPayload(payload: SessionUserPayload): Promise<string> {
  const enc = new TextEncoder();
  const payloadWithIat: SessionUserPayload = {
    ...payload,
    iat: payload.iat || Date.now(),
  };
  const payloadBytes = enc.encode(JSON.stringify(payloadWithIat));
  const payloadB64 = bytesToBase64Url(payloadBytes);
  const key = await importHmacKey();
  if (!key) {
    throw new Error('Server session signing secret is not configured');
  }
  const signatureBuffer = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(signatureBuffer));
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionUserPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const enc = new TextEncoder();
    const key = await importHmacKey();
    if (!key) return null;
    const sigBytes = base64UrlToBytes(sigB64);
    const sigArrayBuffer = new Uint8Array(sigBytes).buffer;
    const isValid = await globalThis.crypto.subtle.verify('HMAC', key, sigArrayBuffer, enc.encode(payloadB64));
    if (!isValid) return null;

    const payloadBytes = base64UrlToBytes(payloadB64);
    const json = new TextDecoder().decode(payloadBytes);
    const parsed = JSON.parse(json) as SessionUserPayload;

    if (!parsed || !parsed.id || !parsed.role || !parsed.exp) return null;
    if (Date.now() > parsed.exp) return null;

    return parsed;
  } catch {
    return null;
  }
}

export interface PendingPushBindPayload {
  purpose: 'pending_push_bind';
  studentId: string;
  deviceFingerprint: string;
  hardwareCoreId?: string;
  exp: number;
}

export async function signPendingPushBindToken(params: {
  studentId: string;
  deviceFingerprint: string;
  hardwareCoreId?: string;
  ttlMs?: number;
}): Promise<string> {
  const enc = new TextEncoder();
  const payload: PendingPushBindPayload = {
    purpose: 'pending_push_bind',
    studentId: params.studentId,
    deviceFingerprint: params.deviceFingerprint,
    hardwareCoreId: params.hardwareCoreId || '',
    exp: Date.now() + (params.ttlMs || 1000 * 60 * 60 * 72), // 72 hours
  };
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  if (!key) {
    throw new Error('Web Crypto subtle API unavailable');
  }
  const signatureBuffer = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(signatureBuffer));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyPendingPushBindToken(
  token: string | undefined | null
): Promise<PendingPushBindPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const enc = new TextEncoder();
    const key = await importHmacKey();
    if (!key) return null;
    const sigBytes = base64UrlToBytes(sigB64);
    const sigArrayBuffer = new Uint8Array(sigBytes).buffer;
    const isValid = await globalThis.crypto.subtle.verify('HMAC', key, sigArrayBuffer, enc.encode(payloadB64));
    if (!isValid) return null;

    const json = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const parsed = JSON.parse(json) as PendingPushBindPayload;
    if (parsed?.purpose !== 'pending_push_bind' || !parsed.studentId || !parsed.exp) return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface DocumentAccessPayload {
  purpose: 'document_access';
  itemId: string;
  courseId: string;
  userId: string;
  uaHash?: string;
  exp: number;
}

export async function signDocumentAccessToken(params: {
  itemId: string;
  courseId: string;
  userId: string;
  uaHash?: string;
  ttlMs?: number;
}): Promise<string> {
  const enc = new TextEncoder();
  const payload: DocumentAccessPayload = {
    purpose: 'document_access',
    itemId: params.itemId,
    courseId: params.courseId,
    userId: params.userId,
    uaHash: params.uaHash || undefined,
    exp: Date.now() + (params.ttlMs || 1000 * 60 * 20), // Short-lived 20 minutes
  };
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  if (!key) {
    throw new Error('Server document signing secret is not configured');
  }
  const signatureBuffer = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(signatureBuffer));
  return `${payloadB64}.${sigB64}`;
}

export type DocumentTokenVerifyResult =
  | { valid: true; payload: DocumentAccessPayload }
  | { valid: false; reason: 'malformed' | 'invalid_signature' | 'expired' };

export async function verifyDocumentAccessTokenDetailed(
  token: string | undefined | null
): Promise<DocumentTokenVerifyResult> {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'malformed' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'malformed' };
  }

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return { valid: false, reason: 'malformed' };
  }

  try {
    const enc = new TextEncoder();
    const key = await importHmacKey();
    if (!key) return { valid: false, reason: 'malformed' };
    const sigBytes = base64UrlToBytes(sigB64);
    const sigArrayBuffer = new Uint8Array(sigBytes).buffer;
    const isValid = await globalThis.crypto.subtle.verify('HMAC', key, sigArrayBuffer, enc.encode(payloadB64));
    if (!isValid) {
      return { valid: false, reason: 'invalid_signature' };
    }

    const json = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const parsed = JSON.parse(json) as DocumentAccessPayload;
    if (
      parsed?.purpose !== 'document_access' ||
      !parsed.itemId ||
      !parsed.courseId ||
      !parsed.userId ||
      !parsed.exp
    ) {
      return { valid: false, reason: 'malformed' };
    }
    if (Date.now() > parsed.exp) {
      return { valid: false, reason: 'expired' };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, reason: 'malformed' };
  }
}

export async function verifyDocumentAccessToken(
  token: string | undefined | null
): Promise<DocumentAccessPayload | null> {
  const res = await verifyDocumentAccessTokenDetailed(token);
  return res.valid ? res.payload : null;
}

export interface DeviceBanPayload {
  purpose: 'hardware_device_ban';
  serial: string;
  fingerprint: string;
  reason: string;
  bannedAt: string;
  exp: number;
}

export async function signDeviceBanPayload(params: {
  serial: string;
  fingerprint: string;
  reason: string;
  bannedAt?: string;
}): Promise<string> {
  const enc = new TextEncoder();
  const payload: DeviceBanPayload = {
    purpose: 'hardware_device_ban',
    serial: params.serial.slice(0, 64),
    fingerprint: params.fingerprint.slice(0, 128),
    reason: params.reason.slice(0, 300),
    bannedAt: params.bannedAt || new Date().toISOString(),
    exp: Date.now() + 1000 * 60 * 60 * 24 * 365 * 5, // 5 years persistent lock
  };
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  if (!key) {
    throw new Error('Server signing secret is not configured');
  }
  const signatureBuffer = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(signatureBuffer));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyDeviceBanToken(
  token: string | undefined | null
): Promise<DeviceBanPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const enc = new TextEncoder();
    const key = await importHmacKey();
    if (!key) return null;
    const sigBytes = base64UrlToBytes(sigB64);
    const sigArrayBuffer = new Uint8Array(sigBytes).buffer;
    const isValid = await globalThis.crypto.subtle.verify('HMAC', key, sigArrayBuffer, enc.encode(payloadB64));
    if (!isValid) return null;

    const json = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const parsed = JSON.parse(json) as DeviceBanPayload;
    if (parsed?.purpose !== 'hardware_device_ban' || !parsed.exp) return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
