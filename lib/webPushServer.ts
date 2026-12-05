import 'server-only';

import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  type AssistantPermissionsConfig,
  type StudentGranularPermissions,
  canAccessCourse,
  normalizeAssistantPermissions,
} from '@/lib/assistantPermissions';

const VAPID_ENTITY = 'web_push_vapid_config';
const SUBSCRIPTION_ENTITY = 'web_push_subscription';
const TEACHER_ID = 'a0000000-0000-4000-8000-000000000001';

const textEncoder = new TextEncoder();

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
  badge?: string;
  image?: string;
  requireInteraction?: boolean;
  data?: Record<string, unknown>;
}

interface StoredVapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

const globalForPush = globalThis as unknown as {
  __mrRadwanVapidKeys?: StoredVapidKeys;
  __mrRadwanVapidPromise?: Promise<StoredVapidKeys>;
};

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array {
  const clean = input.trim().replace(/-/g, '+').replace(/_/g, '/');
  const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
  const binary = atob(clean + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function padTo32Bytes(bytes: Uint8Array): Uint8Array {
  if (bytes.length === 32) return bytes;
  if (bytes.length > 32) return bytes.slice(bytes.length - 32);
  const out = new Uint8Array(32);
  out.set(bytes, 32 - bytes.length);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

async function hmacSha256(keyBytes: Uint8Array, dataBytes: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign(
    'HMAC',
    cryptoKey,
    dataBytes.buffer.slice(dataBytes.byteOffset, dataBytes.byteOffset + dataBytes.byteLength) as ArrayBuffer
  );
  return new Uint8Array(sig);
}

async function generateVapidKeyPair(): Promise<{ publicKey: string; privateKey: string }> {
  const keyPair = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const jwk = await globalThis.crypto.subtle.exportKey('jwk', keyPair.privateKey);
  if (!jwk.x || !jwk.y || !jwk.d) {
    throw new Error('Failed to export generated VAPID ECDSA P-256 JWK');
  }
  const x = padTo32Bytes(fromBase64Url(jwk.x));
  const y = padTo32Bytes(fromBase64Url(jwk.y));
  const rawPublic = concatBytes(new Uint8Array([0x04]), x, y);
  return {
    publicKey: toBase64Url(rawPublic),
    privateKey: jwk.d,
  };
}

async function createVapidAuthorizationHeader(endpoint: string, keys: StoredVapidKeys): Promise<string> {
  const parsedUrl = new URL(endpoint);
  const audience = parsedUrl.origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
  const sub =
    keys.subject.startsWith('mailto:') || keys.subject.startsWith('https://')
      ? keys.subject
      : `mailto:${keys.subject}`;

  const pubRaw = fromBase64Url(keys.publicKey);
  if (pubRaw.length !== 65 || pubRaw[0] !== 0x04) {
    throw new Error('Invalid VAPID public key format');
  }

  const x = toBase64Url(pubRaw.slice(1, 33));
  const y = toBase64Url(pubRaw.slice(33, 65));

  const signingKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d: keys.privateKey,
      ext: true,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const headerB64 = toBase64Url(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = toBase64Url(
    textEncoder.encode(JSON.stringify({ aud: audience, exp, sub }))
  );
  const unsignedToken = `${headerB64}.${payloadB64}`;
  const unsignedBytes = textEncoder.encode(unsignedToken);

  const signature = new Uint8Array(
    await globalThis.crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      signingKey,
      unsignedBytes.buffer.slice(unsignedBytes.byteOffset, unsignedBytes.byteOffset + unsignedBytes.byteLength) as ArrayBuffer
    )
  );

  const jwt = `${unsignedToken}.${toBase64Url(signature)}`;
  return `vapid t=${jwt}, k=${keys.publicKey}`;
}

async function encryptWebPushPayload(
  plaintext: string,
  p256dh: string,
  auth: string
): Promise<Uint8Array> {
  const uaPublicBytes = fromBase64Url(p256dh);
  const authSecretBytes = fromBase64Url(auth);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid subscription p256dh public key');
  }
  if (authSecretBytes.length < 16) {
    throw new Error('Invalid subscription auth secret');
  }

  const asKeyPair = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicRaw = new Uint8Array(
    await globalThis.crypto.subtle.exportKey('raw', asKeyPair.publicKey)
  );

  const uaPublicKey = await globalThis.crypto.subtle.importKey(
    'raw',
    uaPublicBytes.buffer.slice(uaPublicBytes.byteOffset, uaPublicBytes.byteOffset + uaPublicBytes.byteLength) as ArrayBuffer,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const sharedSecret = new Uint8Array(
    await globalThis.crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      asKeyPair.privateKey,
      256
    )
  );

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));

  // RFC 8291 key derivation (aes128gcm)
  const prkKey = await hmacSha256(authSecretBytes, sharedSecret);
  const keyInfo = concatBytes(
    textEncoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicRaw
  );
  const ikm = await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([0x01])));

  const prk = await hmacSha256(salt, ikm);
  const cek = (
    await hmacSha256(
      prk,
      concatBytes(textEncoder.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([0x01]))
    )
  ).slice(0, 16);

  const nonce = (
    await hmacSha256(
      prk,
      concatBytes(textEncoder.encode('Content-Encoding: nonce\0'), new Uint8Array([0x01]))
    )
  ).slice(0, 12);

  const aesKey = await globalThis.crypto.subtle.importKey(
    'raw',
    cek.buffer.slice(cek.byteOffset, cek.byteOffset + cek.byteLength) as ArrayBuffer,
    'AES-GCM',
    false,
    ['encrypt']
  );

  const paddedPlaintext = concatBytes(textEncoder.encode(plaintext), new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: nonce.buffer.slice(nonce.byteOffset, nonce.byteOffset + nonce.byteLength) as ArrayBuffer,
      },
      aesKey,
      paddedPlaintext.buffer.slice(
        paddedPlaintext.byteOffset,
        paddedPlaintext.byteOffset + paddedPlaintext.byteLength
      ) as ArrayBuffer
    )
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096, false);

  return concatBytes(
    salt,
    recordSize,
    new Uint8Array([asPublicRaw.length]),
    asPublicRaw,
    ciphertext
  );
}

function isValidVapidPair(pub?: string | null, priv?: string | null): boolean {
  return Boolean(
    pub &&
      priv &&
      pub.trim().length >= 40 &&
      priv.trim().length >= 30 &&
      !pub.includes('replace-with') &&
      !priv.includes('replace-with')
  );
}

export async function getOrCreateVapidKeys(): Promise<StoredVapidKeys> {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = (process.env.VAPID_SUBJECT || 'mailto:support@mrmohamedradwan.com').trim();

  if (isValidVapidPair(envPublic, envPrivate)) {
    const keys = { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
    globalForPush.__mrRadwanVapidKeys = keys;
    return keys;
  }

  if (globalForPush.__mrRadwanVapidKeys) {
    return globalForPush.__mrRadwanVapidKeys;
  }

  if (globalForPush.__mrRadwanVapidPromise) {
    return globalForPush.__mrRadwanVapidPromise;
  }

  globalForPush.__mrRadwanVapidPromise = (async () => {
    try {
      const { data: existingRows } = await supabaseAdmin
        .from('audit_logs')
        .select('id, details')
        .eq('target_entity', VAPID_ENTITY)
        .eq('action_type', 'VAPID_KEYS')
        .order('created_at', { ascending: true })
        .limit(1);

      const stored = existingRows?.[0]?.details;
      if (stored && isValidVapidPair(stored.publicKey, stored.privateKey)) {
        const keys: StoredVapidKeys = {
          publicKey: stored.publicKey,
          privateKey: stored.privateKey,
          subject: stored.subject || envSubject,
        };
        globalForPush.__mrRadwanVapidKeys = keys;
        return keys;
      }

      const generated = await generateVapidKeyPair();
      const newKeys: StoredVapidKeys = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject: envSubject,
      };

      await supabaseAdmin.from('audit_logs').insert([
        {
          id: globalThis.crypto.randomUUID(),
          actor_id: null,
          actor_name: 'Web Push Engine',
          actor_role: 'teacher',
          action_type: 'VAPID_KEYS',
          target_entity: VAPID_ENTITY,
          target_id: null,
          details: newKeys,
          created_at: new Date().toISOString(),
        },
      ]);

      globalForPush.__mrRadwanVapidKeys = newKeys;
      return newKeys;
    } catch (err) {
      console.warn('VAPID persistent storage fallback warning:', err);
      const generated = await generateVapidKeyPair();
      const ephemeralKeys: StoredVapidKeys = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject: envSubject,
      };
      globalForPush.__mrRadwanVapidKeys = ephemeralKeys;
      return ephemeralKeys;
    } finally {
      globalForPush.__mrRadwanVapidPromise = undefined;
    }
  })();

  return globalForPush.__mrRadwanVapidPromise;
}

export async function getPublicVapidKey(): Promise<string> {
  const keys = await getOrCreateVapidKeys();
  return keys.publicKey;
}

async function endpointHash(endpoint: string): Promise<string> {
  const encoded = textEncoder.encode(endpoint);
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

export function isValidPushSubscription(sub: any): sub is {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
} {
  if (!sub || typeof sub !== 'object') return false;
  if (typeof sub.endpoint !== 'string') return false;
  try {
    const parsed = new URL(sub.endpoint);
    if (parsed.protocol !== 'https:') return false;
  } catch {
    return false;
  }
  if (!sub.keys || typeof sub.keys !== 'object') return false;
  if (typeof sub.keys.p256dh !== 'string' || sub.keys.p256dh.length < 16) return false;
  if (typeof sub.keys.auth !== 'string' || sub.keys.auth.length < 8) return false;
  return true;
}

export async function saveUserPushSubscription(params: {
  userId: string;
  role: 'student' | 'teacher' | 'assistant' | 'super_admin';
  subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys: { p256dh: string; auth: string };
  };
  userAgent?: string;
  platform?: string;
}): Promise<boolean> {
  if (!params.userId || !isValidPushSubscription(params.subscription)) {
    return false;
  }

  const epHash = await endpointHash(params.subscription.endpoint);
  const nowIso = new Date().toISOString();

  try {
    // Remove any existing records for this exact device endpoint (e.g. account switch or refresh)
    const { data: existingRows } = await supabaseAdmin
      .from('audit_logs')
      .select('id, details')
      .eq('target_entity', SUBSCRIPTION_ENTITY)
      .limit(400);

    const duplicateIds = (existingRows || [])
      .filter(
        (r: any) =>
          r.details?.endpoint === params.subscription.endpoint ||
          r.details?.endpointHash === epHash
      )
      .map((r: any) => r.id);

    if (duplicateIds.length > 0) {
      await supabaseAdmin.from('audit_logs').delete().in('id', duplicateIds);
    }

    const { error } = await supabaseAdmin.from('audit_logs').insert([
      {
        id: globalThis.crypto.randomUUID(),
        actor_id: null,
        actor_name: params.role,
        actor_role: params.role,
        action_type: 'PUSH_SUBSCRIPTION_ACTIVE',
        target_entity: SUBSCRIPTION_ENTITY,
        target_id: params.userId,
        details: {
          userId: params.userId,
          role: params.role,
          endpoint: params.subscription.endpoint,
          endpointHash: epHash,
          expirationTime: params.subscription.expirationTime ?? null,
          keys: {
            p256dh: params.subscription.keys.p256dh,
            auth: params.subscription.keys.auth,
          },
          platform: params.platform || 'web',
          userAgent: (params.userAgent || '').slice(0, 220),
          updatedAt: nowIso,
        },
        created_at: nowIso,
      },
    ]);

    if (error) {
      console.error('saveUserPushSubscription error:', error);
      return false;
    }

    return true;
  } catch (err) {
    console.error('saveUserPushSubscription exception:', err);
    return false;
  }
}

export async function removeUserPushSubscription(userId: string, endpoint?: string): Promise<boolean> {
  try {
    const { data: rows } = await supabaseAdmin
      .from('audit_logs')
      .select('id, target_id, details')
      .eq('target_entity', SUBSCRIPTION_ENTITY)
      .eq('target_id', userId);

    if (!rows || rows.length === 0) return true;

    const toDelete = endpoint
      ? rows.filter((r: any) => r.details?.endpoint === endpoint).map((r: any) => r.id)
      : rows.map((r: any) => r.id);

    if (toDelete.length > 0) {
      await supabaseAdmin.from('audit_logs').delete().in('id', toDelete);
    }
    return true;
  } catch (err) {
    console.error('removeUserPushSubscription error:', err);
    return false;
  }
}

export async function getUserPushSubscriptionCount(userId: string): Promise<number> {
  try {
    const { data } = await supabaseAdmin
      .from('audit_logs')
      .select('id')
      .eq('target_entity', SUBSCRIPTION_ENTITY)
      .eq('target_id', userId);
    return (data || []).length;
  } catch {
    return 0;
  }
}

export async function isEndpointRegisteredForUser(
  userId: string,
  endpoint?: string
): Promise<{ count: number; endpointRegistered: boolean }> {
  try {
    const { data } = await supabaseAdmin
      .from('audit_logs')
      .select('id, details')
      .eq('target_entity', SUBSCRIPTION_ENTITY)
      .eq('target_id', userId);

    const rows = data || [];
    const epClean = (endpoint || '').trim();
    const endpointRegistered = epClean
      ? rows.some((r: any) => (r.details?.endpoint || '').trim() === epClean)
      : rows.length > 0;
    return { count: rows.length, endpointRegistered };
  } catch {
    return { count: 0, endpointRegistered: false };
  }
}

/**
 * Awaits outbound Web Push network delivery inside Server Actions & API Routes
 * with a bounded timeout so Next.js never drops pending fetch requests prematurely.
 */
export async function dispatchPushSafely<T>(
  pushPromise: Promise<T>,
  timeoutMs = 4500
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    return await Promise.race([pushPromise.catch(() => null), timeoutPromise]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function deliverToSubscriptionRows(
  rows: Array<{ id: string; details: any }>,
  payload: WebPushPayload
): Promise<{ sent: number; removed: number }> {
  if (!rows || rows.length === 0) return { sent: 0, removed: 0 };

  const keys = await getOrCreateVapidKeys();

  const notificationBody = JSON.stringify({
    title: payload.title || 'منصة مستر محمد رضوان 🌟',
    body: payload.body,
    url: payload.url || '/',
    tag: payload.tag || `mr_radwan_${Date.now()}`,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    image: payload.image,
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      url: payload.url || '/',
      ...(payload.data || {}),
    },
  });

  // Deduplicate identical endpoints in a single send batch
  const seenEndpoints = new Set<string>();
  const uniqueRows = rows.filter((r) => {
    const ep = r.details?.endpoint;
    if (!ep || seenEndpoints.has(ep)) return false;
    seenEndpoints.add(ep);
    return true;
  });

  const staleIds: string[] = [];
  let sent = 0;

  await Promise.allSettled(
    uniqueRows.map(async (row) => {
      const endpoint = row.details?.endpoint;
      const p256dh = row.details?.keys?.p256dh;
      const auth = row.details?.keys?.auth;
      if (!endpoint || !p256dh || !auth) {
        staleIds.push(row.id);
        return;
      }

      try {
        const [authHeader, encryptedBody] = await Promise.all([
          createVapidAuthorizationHeader(endpoint, keys),
          encryptWebPushPayload(notificationBody, p256dh, auth),
        ]);

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/octet-stream',
            'Content-Encoding': 'aes128gcm',
            TTL: '604800',
            Urgency: 'high',
          },
          body: encryptedBody.buffer.slice(
            encryptedBody.byteOffset,
            encryptedBody.byteOffset + encryptedBody.byteLength
          ) as ArrayBuffer,
        });

        if (response.ok) {
          sent += 1;
        } else if (
          response.status === 401 ||
          response.status === 403 ||
          response.status === 404 ||
          response.status === 410
        ) {
          const errText = await response.text().catch(() => '');
          console.warn('webpush removing invalid/expired endpoint:', response.status, errText.slice(0, 140));
          staleIds.push(row.id);
        } else {
          const errText = await response.text().catch(() => '');
          console.warn('webpush delivery non-fatal warning:', response.status, errText.slice(0, 140));
        }
      } catch (err: any) {
        console.warn('webpush delivery non-fatal warning:', err?.message || err);
      }
    })
  );

  if (staleIds.length > 0) {
    try {
      await supabaseAdmin.from('audit_logs').delete().in('id', staleIds);
    } catch {}
  }

  return { sent, removed: staleIds.length };
}

export async function sendPushToUsers(
  userIds: string[],
  payload: WebPushPayload
): Promise<{ sent: number; removed: number }> {
  const cleanIds = Array.from(new Set(userIds.map((id) => (id || '').trim()).filter(Boolean)));
  if (cleanIds.length === 0) return { sent: 0, removed: 0 };

  try {
    const { data: rows } = await supabaseAdmin
      .from('audit_logs')
      .select('id, details')
      .eq('target_entity', SUBSCRIPTION_ENTITY)
      .in('target_id', cleanIds);

    return await deliverToSubscriptionRows(rows || [], payload);
  } catch (err) {
    console.warn('sendPushToUsers error:', err);
    return { sent: 0, removed: 0 };
  }
}

export async function sendPushToStaff(
  payload: WebPushPayload,
  options?: {
    includeTeacher?: boolean;
    requiredStudentPerm?: keyof StudentGranularPermissions;
    requiredSupportType?: 'academic' | 'technical';
    courseId?: string | null;
    specificAssistantId?: string | null;
  }
): Promise<{ sent: number; removed: number }> {
  try {
    const { data: staffSubs } = await supabaseAdmin
      .from('audit_logs')
      .select('id, target_id, actor_role, details')
      .eq('target_entity', SUBSCRIPTION_ENTITY)
      .in('actor_role', ['teacher', 'super_admin', 'assistant']);

    if (!staffSubs || staffSubs.length === 0) {
      return { sent: 0, removed: 0 };
    }

    const teacherRows =
      options?.includeTeacher === false
        ? []
        : staffSubs.filter(
            (r: any) =>
              r.actor_role === 'teacher' ||
              r.actor_role === 'super_admin' ||
              r.target_id === TEACHER_ID
          );

    const assistantSubs = staffSubs.filter((r: any) => r.actor_role === 'assistant');
    let eligibleAssistantRows: any[] = [];

    if (assistantSubs.length > 0) {
      const assistantIds = Array.from(
        new Set(assistantSubs.map((r: any) => r.target_id).filter(Boolean))
      );

      if (options?.specificAssistantId) {
        eligibleAssistantRows = assistantSubs.filter(
          (r: any) => r.target_id === options.specificAssistantId
        );
      } else {
        const [{ data: profiles }, { data: permsRows }, { data: matrixRows }] = await Promise.all([
          supabaseAdmin
            .from('profiles')
            .select('id, is_frozen, status')
            .in('id', assistantIds),
          supabaseAdmin
            .from('assistant_permissions')
            .select('*')
            .in('assistant_id', assistantIds),
          supabaseAdmin
            .from('audit_logs')
            .select('target_id, details, created_at')
            .eq('target_entity', 'assistant_permissions_matrix')
            .in('target_id', assistantIds)
            .order('created_at', { ascending: false }),
        ]);

        const activeAssistants = new Set(
          (profiles || [])
            .filter((p: any) => !p.is_frozen && p.status !== 'banned')
            .map((p: any) => p.id)
        );

        const matrixMap = new Map<string, AssistantPermissionsConfig>();
        for (const aid of assistantIds) {
          if (!activeAssistants.has(aid)) continue;
          const leg = (permsRows || []).find((p: any) => p.assistant_id === aid);
          const mRow = (matrixRows || []).find((m: any) => m.target_id === aid);
          const override = (leg as any)?.permissions_matrix || mRow?.details || null;
          matrixMap.set(aid, normalizeAssistantPermissions(leg || undefined, override));
        }

        eligibleAssistantRows = assistantSubs.filter((sub: any) => {
          const matrix = matrixMap.get(sub.target_id);
          if (!matrix) return false;

          if (options?.requiredStudentPerm) {
            if (!matrix.studentPermissions?.[options.requiredStudentPerm]) return false;
          }

          if (options?.requiredSupportType === 'technical') {
            if (!matrix.canHandleTechnicalSupport) return false;
          } else if (options?.requiredSupportType === 'academic') {
            if (!matrix.canHandleAcademicSupport) return false;
            if (options.courseId && !canAccessCourse(matrix, options.courseId)) return false;
          }

          return true;
        });
      }
    }

    return await deliverToSubscriptionRows([...teacherRows, ...eligibleAssistantRows], payload);
  } catch (err) {
    console.warn('sendPushToStaff error:', err);
    return { sent: 0, removed: 0 };
  }
}

export async function sendPushToEnrolledStudents(
  courseId: string,
  payload: WebPushPayload
): Promise<{ sent: number; removed: number }> {
  if (!courseId) return { sent: 0, removed: 0 };
  try {
    const [{ data: course }, { data: enrollments }] = await Promise.all([
      supabaseAdmin
        .from('courses')
        .select('id, is_free, price, stage, grade, is_published')
        .eq('id', courseId)
        .maybeSingle(),
      supabaseAdmin
        .from('course_enrollments')
        .select('student_id')
        .eq('course_id', courseId)
        .eq('is_active', true),
    ]);

    if (course && course.is_published === false) {
      return { sent: 0, removed: 0 };
    }

    const studentIds = new Set<string>((enrollments || []).map((e: any) => e.student_id).filter(Boolean));

    // If it's a published free course and few explicit enrollments exist, also notify matching grade active students
    if (course && (course.is_free === true || Number(course.price) === 0)) {
      let stuQuery = supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('role', 'student')
        .eq('status', 'active');
      if (course.stage) stuQuery = stuQuery.eq('stage', course.stage);
      if (course.grade) stuQuery = stuQuery.eq('grade', course.grade);
      const { data: freeGradeStudents } = await stuQuery.limit(300);
      (freeGradeStudents || []).forEach((s: any) => s.id && studentIds.add(s.id));
    }

    return await sendPushToUsers(Array.from(studentIds), payload);
  } catch (err) {
    console.warn('sendPushToEnrolledStudents error:', err);
    return { sent: 0, removed: 0 };
  }
}

export async function sendPushToFilteredStudents(
  filter: { stage?: string | null; grade?: number | null },
  payload: WebPushPayload
): Promise<{ sent: number; removed: number }> {
  try {
    let query = supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('role', 'student')
      .eq('status', 'active');

    if (filter.stage) query = query.eq('stage', filter.stage);
    if (filter.grade) query = query.eq('grade', Number(filter.grade));

    const { data: students } = await query.limit(500);
    const ids = (students || []).map((s: any) => s.id).filter(Boolean);
    return await sendPushToUsers(ids, payload);
  } catch (err) {
    console.warn('sendPushToFilteredStudents error:', err);
    return { sent: 0, removed: 0 };
  }
}
