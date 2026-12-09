import 'server-only';

import { headers } from 'next/headers';
import type { NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

export function normalizeUuid(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}

export function pickAllowedFields<T extends Record<string, unknown>>(
  input: unknown,
  allowedKeys: readonly string[]
): Partial<T> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  const allowedSet = new Set(allowedKeys);
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (allowedSet.has(k) && v !== undefined) {
      out[k] = v;
    }
  }
  return out as Partial<T>;
}

export function sanitizePlainText(val: unknown, maxLength = 2000): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_REGEX = /^[0-9a-fA-F:]{2,39}$/;

export function isValidIpAddress(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 45) return false;
  if (IPV4_REGEX.test(trimmed)) return true;
  if (trimmed.includes(':') && IPV6_REGEX.test(trimmed)) {
    const colons = trimmed.split(':').length - 1;
    return colons >= 2 && colons <= 7 && !trimmed.includes(':::');
  }
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return true;
  }
  if (!IPV4_REGEX.test(lower)) return false;
  const parts = lower.split('.').map(Number);
  if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  return false;
}

export function isSafeHttpOrRelativeUrl(
  rawUrl: unknown,
  options: { allowRelative?: boolean; allowHttp?: boolean; allowDataImage?: boolean } = {}
): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;

  if (options.allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return !trimmed.includes('\\');
  }

  if (options.allowDataImage && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    const allowedProtocols = options.allowHttp ? ['https:', 'http:'] : ['https:'];
    if (!allowedProtocols.includes(parsed.protocol)) return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    if (isValidIpAddress(host) && isPrivateOrReservedIp(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Extracts hardened client IP from proxy headers without trusting forged non-IP or client-prepended private hops.
 */
export async function getClientIpAddress(req?: NextRequest | Request): Promise<string> {
  try {
    const h = req ? req.headers : await headers();
    const cfIp = h.get('cf-connecting-ip')?.trim();
    if (cfIp && isValidIpAddress(cfIp)) {
      return cfIp;
    }

    const xForwardedFor = h.get('x-forwarded-for');
    if (xForwardedFor) {
      const candidates = xForwardedFor
        .split(',')
        .map((s) => s.trim())
        .filter((s) => isValidIpAddress(s));

      // Walk right-to-left to skip attacker-forged leftmost entries and pick the outermost real client IP
      for (let i = candidates.length - 1; i >= 0; i--) {
        if (!isPrivateOrReservedIp(candidates[i])) {
          return candidates[i];
        }
      }
      if (candidates.length > 0) {
        return candidates[candidates.length - 1];
      }
    }

    const realIp = h.get('x-real-ip')?.trim();
    if (realIp && isValidIpAddress(realIp)) {
      return realIp;
    }
  } catch {}
  return 'unknown';
}

export async function getRequestRiskSignals(req?: NextRequest | Request): Promise<{
  ip: string;
  uaHash: string;
  hasForwardedSpoofAttempt: boolean;
}> {
  const ip = await getClientIpAddress(req);
  let uaHash = 'unknown';
  let hasForwardedSpoofAttempt = false;
  try {
    const h = req ? req.headers : await headers();
    const xff = h.get('x-forwarded-for') || '';
    if (xff) {
      const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.some((p) => !isValidIpAddress(p)) || parts.length > 6) {
        hasForwardedSpoofAttempt = true;
      }
    }
    const ua = (h.get('user-agent') || '').trim().slice(0, 300);
    const lang = (h.get('accept-language') || '').trim().slice(0, 64);
    const rawFingerprint = `${ua}|${lang}`;
    const bytes = new TextEncoder().encode(rawFingerprint);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    uaHash = Array.from(new Uint8Array(digest))
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {}
  return { ip, uaHash, hasForwardedSpoofAttempt };
}

interface RateLimitEntry {
  timestamps: number[];
  blockedUntil: number;
}

const MAX_RATE_BUCKET_KEYS = 5000;
const rateLimitStore = new Map<string, RateLimitEntry>();

function pruneRateLimitStore(now: number) {
  if (rateLimitStore.size < MAX_RATE_BUCKET_KEYS) return;
  for (const [key, entry] of rateLimitStore.entries()) {
    if (entry.blockedUntil <= now && entry.timestamps.length === 0) {
      rateLimitStore.delete(key);
    }
  }
  if (rateLimitStore.size >= MAX_RATE_BUCKET_KEYS) {
    // Evict oldest keys deterministically
    let removed = 0;
    for (const key of rateLimitStore.keys()) {
      rateLimitStore.delete(key);
      removed++;
      if (removed >= 1000) break;
    }
  }
}

export interface RateLimitCheckParams {
  scope: string;
  identifier: string;
  maxAttempts: number;
  windowMs: number;
  blockDurationMs?: number;
  persistToAudit?: boolean;
  alertOnBlock?: boolean;
  alertTitle?: string;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: 'student' | 'assistant' | 'teacher' | 'super_admin' | null;
  metadata?: Record<string, unknown>;
  req?: NextRequest | Request;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export async function checkAndConsumeRateLimit(params: RateLimitCheckParams): Promise<RateLimitResult> {
  const now = Date.now();
  const cleanId = (params.identifier || 'anonymous').trim().toLowerCase().slice(0, 120);
  const bucketKey = `${params.scope}:${cleanId}`;

  pruneRateLimitStore(now);

  let entry = rateLimitStore.get(bucketKey);
  if (!entry) {
    entry = { timestamps: [], blockedUntil: 0 };
    rateLimitStore.set(bucketKey, entry);
  }

  if (entry.blockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  const cutoff = now - params.windowMs;
  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

  if (entry.timestamps.length >= params.maxAttempts) {
    const blockMs = params.blockDurationMs ?? params.windowMs;
    entry.blockedUntil = now + blockMs;
    const retryAfterSeconds = Math.max(1, Math.ceil(blockMs / 1000));

    if (params.alertOnBlock) {
      await recordSecurityAlert({
        actionType: `RATE_LIMIT_BLOCK_${params.scope.toUpperCase()}`,
        title: params.alertTitle || `تم حظر محاولات متكررة على (${params.scope})`,
        actorId: params.actorId || null,
        actorName: params.actorName || cleanId,
        actorRole: params.actorRole || null,
        details: {
          scope: params.scope,
          identifier: cleanId,
          attemptsInWindow: entry.timestamps.length,
          windowSeconds: Math.round(params.windowMs / 1000),
          ...(params.metadata || {}),
        },
        req: params.req,
      });
    }

    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  // Persistent DB check for high-value auth/OTP/code endpoints across serverless cold starts
  if (params.persistToAudit) {
    try {
      const windowIso = new Date(cutoff).toISOString();
      const actionTag = `RL:${params.scope}:${cleanId}`.slice(0, 100);
      const { count } = await supabaseAdmin
        .from('audit_logs')
        .select('id', { count: 'exact', head: true })
        .eq('target_entity', 'security_rate_limit')
        .eq('action_type', actionTag)
        .gte('created_at', windowIso);

      if ((count || 0) >= params.maxAttempts) {
        const blockMs = params.blockDurationMs ?? params.windowMs;
        entry.blockedUntil = now + blockMs;
        if (params.alertOnBlock) {
          await recordSecurityAlert({
            actionType: `RATE_LIMIT_BLOCK_${params.scope.toUpperCase()}`,
            title: params.alertTitle || `نشاط تخمين أو سحب بيانات على (${params.scope})`,
            actorId: params.actorId || null,
            actorName: params.actorName || cleanId,
            actorRole: params.actorRole || null,
            details: {
              scope: params.scope,
              identifier: cleanId,
              persistedCount: count,
              ...(params.metadata || {}),
            },
            req: params.req,
          });
        }
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(blockMs / 1000)),
        };
      }

      const ip = await getClientIpAddress(params.req);
      await supabaseAdmin.from('audit_logs').insert({
        actor_id: normalizeUuid(params.actorId),
        actor_name: (params.actorName || cleanId).slice(0, 140),
        actor_role: params.actorRole || null,
        action_type: actionTag,
        target_entity: 'security_rate_limit',
        target_id: null,
        details: {
          scope: params.scope,
          identifier: cleanId,
          ...(params.metadata || {}),
        },
        ip_address: ip,
      });
    } catch {
      // Non-fatal: in-memory guard remains enforced
    }
  }

  entry.timestamps.push(now);
  return {
    allowed: true,
    remaining: Math.max(0, params.maxAttempts - entry.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitBucket(scope: string, identifier: string): void {
  const cleanId = (identifier || 'anonymous').trim().toLowerCase().slice(0, 120);
  rateLimitStore.delete(`${scope}:${cleanId}`);
}

export async function recordSecurityAlert(params: {
  actionType: string;
  title: string;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: 'student' | 'assistant' | 'teacher' | 'super_admin' | null;
  targetId?: string | null;
  severity?: 'medium' | 'high' | 'critical';
  details?: Record<string, unknown>;
  req?: NextRequest | Request;
}): Promise<void> {
  try {
    const ip = await getClientIpAddress(params.req);
    await supabaseAdmin.from('audit_logs').insert({
      actor_id: normalizeUuid(params.actorId),
      actor_name: params.actorName ? String(params.actorName).slice(0, 140) : 'حماية المنصة',
      actor_role: params.actorRole || null,
      action_type: params.actionType.slice(0, 95),
      target_entity: 'security_alert',
      target_id: normalizeUuid(params.targetId),
      details: {
        title: params.title,
        severity: params.severity || 'high',
        timestamp: new Date().toISOString(),
        ...(params.details || {}),
      },
      ip_address: ip,
    });
  } catch {
    // Never break primary flow on audit telemetry error
  }
}

// =========================================================================
// SILENT ADAPTIVE TARPIT (Slows down brute-force attackers without hurting users)
// =========================================================================
interface TarpitEntry {
  failures: number;
  updatedAt: number;
}
const tarpitStore = new Map<string, TarpitEntry>();
const MAX_TARPIT_KEYS = 5000;

function pruneTarpitStore(now: number) {
  if (tarpitStore.size < MAX_TARPIT_KEYS) return;
  for (const [k, v] of tarpitStore.entries()) {
    if (now - v.updatedAt > 20 * 60 * 1000) {
      tarpitStore.delete(k);
    }
  }
}

export async function applyAdaptiveTarpit(scope: string, identifier: string): Promise<number> {
  const now = Date.now();
  pruneTarpitStore(now);
  const cleanId = (identifier || 'anonymous').trim().toLowerCase().slice(0, 120);
  const key = `${scope}:${cleanId}`;
  const prev = tarpitStore.get(key);
  const failures = prev && now - prev.updatedAt < 15 * 60 * 1000 ? prev.failures + 1 : 1;
  tarpitStore.set(key, { failures, updatedAt: now });

  // Grace for first 2 honest mistakes -> 0ms delay!
  if (failures <= 2) return 0;

  // Exponential backoff capped at 5500ms so legitimate servers don't time out while attacker tools stall
  const delayMs = Math.min(5500, Math.round(700 * Math.pow(1.85, failures - 3)));
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return delayMs;
}

export function resetAdaptiveTarpit(scope: string, identifier: string): void {
  const cleanId = (identifier || 'anonymous').trim().toLowerCase().slice(0, 120);
  tarpitStore.delete(`${scope}:${cleanId}`);
}

// =========================================================================
// HIGH-PRECISION INTRUSION SCORING & TARGETED HARDWARE BAN ENGINE
// Strictly exempts Teacher & Staff; only hardware-bans verified illegal
// data-theft, privilege escalation, exam cheating, or repeated tampering.
// =========================================================================
export type IntrusionSignalType =
  | 'PRIVILEGE_ESCALATION_ATTEMPT'
  | 'EXAM_ANTI_ORACLE_CHEAT'
  | 'DATA_EXFILTRATION_TRAP'
  | 'CROSS_USER_TOKEN_THEFT'
  | 'FORGED_TOKEN_TAMPER'
  | 'MALICIOUS_PAYLOAD_PROBE'
  | 'EXAM_TAMPER_PROBE'
  | 'HONEYPOT_TRAP'
  | 'SCRAPING_BURST_AFTER_429';

const SIGNAL_WEIGHTS: Record<IntrusionSignalType, number> = {
  PRIVILEGE_ESCALATION_ATTEMPT: 100, // Deliberate attempt to steal teacher/student admin data or forge grades
  EXAM_ANTI_ORACLE_CHEAT: 100, // Exploiting homework answer verifier against an exam
  DATA_EXFILTRATION_TRAP: 100, // Authenticated/real device hitting export-db / dump / .env traps
  CROSS_USER_TOKEN_THEFT: 65, // Replaying another student's signed document token (2 hits -> ban)
  FORGED_TOKEN_TAMPER: 65, // Mathematically forged HMAC signature tampering (2 hits -> ban)
  MALICIOUS_PAYLOAD_PROBE: 60, // Injection / traversal payloads (2 hits -> ban)
  EXAM_TAMPER_PROBE: 50, // Repeated malformed/forged exam UUID payloads (2 hits -> ban)
  HONEYPOT_TRAP: 35, // Silent form trap: rejects request immediately, only hardware-bans on 3x bot automation
  SCRAPING_BURST_AFTER_429: 25, // Aggressive burst after rate-limit: requires 4 bursts post-429 to ban
};

interface IntrusionBucket {
  score: number;
  events: string[];
  updatedAt: number;
}
const intrusionStore = new Map<string, IntrusionBucket>();
const TEACHER_ROOT_ID = 'a0000000-0000-4000-8000-000000000001';

export interface DeviceHardwareBanCandidate {
  primaryFingerprint?: string | null;
  hardwareSignature?: string | null;
  deviceSerial?: string | null;
  hardwareCoreId?: string | null;
}

function collectStrictBanFingerprints(device?: DeviceHardwareBanCandidate): string[] {
  if (!device) return [];
  const out = new Set<string>();
  const addSafe = (v?: string | null) => {
    const clean = typeof v === 'string' ? v.trim() : '';
    if (!clean || clean === 'SERVER' || clean === 'SERVER_ENVIRONMENT') return;
    if (/^DEV-(MOBILE|DESKTOP|TABLET)-(ANDROID|WINDOWS|IOS|LINUX|OTHER)-\d+X\d+/i.test(clean)) return;
    if (clean.length >= 6 && clean.length <= 160) {
      out.add(clean);
    }
  };
  addSafe(device.primaryFingerprint);
  addSafe(device.hardwareSignature);
  addSafe(device.deviceSerial);
  // Only include low-entropy hardwareCoreId if no high-entropy identifier exists
  if (out.size === 0) {
    addSafe(device.hardwareCoreId);
  }
  return Array.from(out);
}

async function resolveKnownStudentDeviceTokens(actorId?: string | null): Promise<string[]> {
  if (!actorId || !isValidUuid(actorId) || actorId === TEACHER_ROOT_ID) return [];
  const found = new Set<string>();
  try {
    const { data: prof } = await supabaseAdmin
      .from('profiles')
      .select('primary_device_fingerprint')
      .eq('id', actorId)
      .maybeSingle();
    if (prof?.primary_device_fingerprint && typeof prof.primary_device_fingerprint === 'string') {
      const clean = prof.primary_device_fingerprint.trim();
      if (clean.length >= 6) found.add(clean);
    }
  } catch {}
  try {
    const { data: devs } = await supabaseAdmin
      .from('student_devices')
      .select('device_fingerprint')
      .eq('student_id', actorId)
      .order('last_used_at', { ascending: false })
      .limit(4);
    for (const d of devs || []) {
      const fp = typeof d?.device_fingerprint === 'string' ? d.device_fingerprint.trim() : '';
      if (fp.length >= 6) found.add(fp);
    }
  } catch {}
  return Array.from(found);
}

export async function banDeviceHardwareServer(params: {
  reason: string;
  device?: DeviceHardwareBanCandidate;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: 'student' | 'assistant' | 'teacher' | 'super_admin' | null;
  bannedBy?: string | null;
  req?: NextRequest | Request;
  metadata?: Record<string, unknown>;
  isAutoIntrusion?: boolean;
}): Promise<{ banned: boolean; serial: string; fingerprints: string[] }> {
  // Never ban Teacher or Staff
  if (
    params.actorId === TEACHER_ROOT_ID ||
    params.actorRole === 'teacher' ||
    params.actorRole === 'super_admin' ||
    params.actorRole === 'assistant'
  ) {
    return { banned: false, serial: '', fingerprints: [] };
  }

  const { ip, uaHash } = await getRequestRiskSignals(params.req);
  const fps = collectStrictBanFingerprints(params.device);

  // If actor is logged in and caller didn't pass hardware fields, bind ban to their actual device fingerprint(s)
  if (params.actorId && isValidUuid(params.actorId)) {
    const knownTokens = await resolveKnownStudentDeviceTokens(params.actorId);
    for (const kt of knownTokens) {
      if (!fps.includes(kt)) fps.push(kt);
    }
  }

  const hasVerifiedTargetIdentity = Boolean(
    fps.length > 0 || (params.actorId && isValidUuid(params.actorId))
  );

  // Never clutter banned_devices with low-value anonymous IP/UA-only rows during auto-intrusions
  if (params.isAutoIntrusion && !hasVerifiedTargetIdentity) {
    return { banned: false, serial: '', fingerprints: [] };
  }

  const explicitSerial =
    params.device?.deviceSerial && params.device.deviceSerial.trim()
      ? params.device.deviceSerial.trim()
      : fps.find((f) => f.startsWith('SN-MR-'));

  const fallbackSerial =
    explicitSerial ||
    (fps[0] && fps[0].length <= 64 ? fps[0] : `SN-MR-${uaHash.toUpperCase()}`);

  if (!fps.includes(fallbackSerial)) {
    fps.push(fallbackSerial);
  }

  const nowIso = new Date().toISOString();
  const cleanReason =
    sanitizePlainText(params.reason, 280) ||
    'تم حظر الجهاز نهائياً لرصد نشاط اختراق أو سحب بيانات غير مصرح به.';

  try {
    const banRows = fps.map((fp) => ({
      device_fingerprint: fp,
      ip_address: ip !== 'unknown' ? ip.slice(0, 48) : null,
      user_agent: uaHash,
      reason: cleanReason,
      banned_by: normalizeUuid(params.bannedBy),
      created_at: nowIso,
    }));

    await supabaseAdmin
      .from('banned_devices')
      .upsert(banRows, { onConflict: 'device_fingerprint' });
  } catch {
    try {
      const minimalRows = fps.map((fp) => ({
        device_fingerprint: fp,
        reason: cleanReason,
      }));
      await supabaseAdmin
        .from('banned_devices')
        .upsert(minimalRows, { onConflict: 'device_fingerprint' });
    } catch {}
  }

  // If linked to a student id during a verified intrusion, lock student status & revoke active sessions
  if (params.actorId && isValidUuid(params.actorId) && params.actorId !== TEACHER_ROOT_ID) {
    try {
      const { revokeUserSessionsServer } = await import('@/lib/serverAuth');
      await revokeUserSessionsServer(params.actorId);
    } catch {}
  }

  await recordSecurityAlert({
    actionType: params.isAutoIntrusion ? 'AUTO_DEVICE_HARDWARE_BAN' : 'MANUAL_DEVICE_HARDWARE_BAN',
    title: params.isAutoIntrusion
      ? `حظر نهائي لجهاز بسبب مخالفة أمنية جسيمة (${fallbackSerial})`
      : `حظر جهاز يدوياً من الإدارة (${fallbackSerial})`,
    actorId: params.actorId || null,
    actorName: params.actorName || fallbackSerial,
    actorRole: params.actorRole || null,
    severity: 'critical',
    details: {
      serial: fallbackSerial,
      fingerprints: fps,
      reason: cleanReason,
      autoBan: Boolean(params.isAutoIntrusion),
      ...(params.metadata || {}),
    },
    req: params.req,
  });

  // Notify Teacher via Web Push ONLY for verified hardware bans on real devices/accounts
  if (params.isAutoIntrusion && !params.metadata?.isExternalScanner) {
    try {
      const { dispatchPushSafely, sendPushToUsers } = await import('@/lib/webPushServer');
      await dispatchPushSafely(
        sendPushToUsers([TEACHER_ROOT_ID], {
          title: '🛡️ تم حظر جهاز متورط في نشاط غير مشروع',
          body: `الجهاز (${fallbackSerial})${params.actorName ? ` · الحساب: ${params.actorName}` : ''} — ${cleanReason}`,
          url: '/teacher/security',
          tag: `auto_hw_ban_${fallbackSerial}`,
        })
      );
    } catch {}
  }

  return { banned: true, serial: fallbackSerial, fingerprints: fps };
}

export async function recordIntrusionSignal(params: {
  signal: IntrusionSignalType;
  reason: string;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: 'student' | 'assistant' | 'teacher' | 'super_admin' | null;
  device?: DeviceHardwareBanCandidate;
  req?: NextRequest | Request;
  metadata?: Record<string, unknown>;
  skipAuditOnLowScore?: boolean;
}): Promise<{ autoBanned: boolean; score: number; serial?: string }> {
  // CRITICAL GUARD: NEVER auto-ban Teacher or Assistants!
  if (
    params.actorId === TEACHER_ROOT_ID ||
    params.actorRole === 'teacher' ||
    params.actorRole === 'super_admin' ||
    params.actorRole === 'assistant'
  ) {
    return { autoBanned: false, score: 0 };
  }

  const { ip, uaHash } = await getRequestRiskSignals(params.req);
  const strictFps = collectStrictBanFingerprints(params.device);
  const identityKey =
    (params.device?.deviceSerial && params.device.deviceSerial.trim()) ||
    strictFps[0] ||
    (params.actorId && isValidUuid(params.actorId) ? params.actorId : `${ip}:${uaHash}`);

  const now = Date.now();
  if (intrusionStore.size > 4000) {
    for (const [k, v] of intrusionStore.entries()) {
      if (now - v.updatedAt > 30 * 60 * 1000) intrusionStore.delete(k);
    }
  }

  const prev = intrusionStore.get(identityKey);
  const withinWindow = prev && now - prev.updatedAt < 30 * 60 * 1000;
  const weight = SIGNAL_WEIGHTS[params.signal] || 40;
  const nextScore = (withinWindow ? prev.score : 0) + weight;
  const events = [...(withinWindow ? prev.events.slice(-8) : []), params.signal];

  intrusionStore.set(identityKey, {
    score: nextScore,
    events,
    updatedAt: now,
  });

  const isImmediateOrHighRisk =
    nextScore >= 100 ||
    params.signal === 'PRIVILEGE_ESCALATION_ATTEMPT' ||
    params.signal === 'EXAM_ANTI_ORACLE_CHEAT' ||
    params.signal === 'DATA_EXFILTRATION_TRAP' ||
    params.signal === 'CROSS_USER_TOKEN_THEFT' ||
    params.signal === 'FORGED_TOKEN_TAMPER';

  const hasBanIdentity = Boolean(
    strictFps.length > 0 || (params.actorId && isValidUuid(params.actorId))
  );

  // Only log high-signal events to audit_logs so Teacher Radar stays crystal-clear
  if (!params.skipAuditOnLowScore || isImmediateOrHighRisk) {
    await recordSecurityAlert({
      actionType: `INTRUSION_${params.signal}`,
      title: params.reason,
      actorId: params.actorId || null,
      actorName: params.actorName || identityKey,
      actorRole: params.actorRole || null,
      severity: nextScore >= 100 ? 'critical' : 'high',
      details: {
        signal: params.signal,
        score: nextScore,
        events,
        ...(params.metadata || {}),
      },
      req: params.req,
    });
  }

  if (nextScore >= 100 && hasBanIdentity) {
    const banRes = await banDeviceHardwareServer({
      reason: params.reason,
      device: params.device,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      req: params.req,
      isAutoIntrusion: true,
      metadata: {
        score: nextScore,
        events,
        ...(params.metadata || {}),
      },
    });
    return { autoBanned: banRes.banned, score: nextScore, serial: banRes.serial };
  }

  return { autoBanned: false, score: nextScore };
}

export function clearSecurityStateForDeviceServer(identifiers: Array<string | null | undefined>): void {
  const cleanKeys = identifiers
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter((v) => v.length >= 3);

  for (const key of cleanKeys) {
    const lower = key.toLowerCase();
    intrusionStore.delete(key);
    intrusionStore.delete(lower);

    for (const storeKey of Array.from(intrusionStore.keys())) {
      if (storeKey === key || storeKey.startsWith(`${key}:`) || storeKey.toLowerCase() === lower) {
        intrusionStore.delete(storeKey);
      }
    }

    for (const tpKey of Array.from(tarpitStore.keys())) {
      if (tpKey.endsWith(`:${lower}`)) {
        tarpitStore.delete(tpKey);
      }
    }

    for (const rlKey of Array.from(rateLimitStore.keys())) {
      if (rlKey.endsWith(`:${lower}`)) {
        rateLimitStore.delete(rlKey);
      }
    }
  }
}

// =========================================================================
// EMERGENCY LOCKDOWN MODE CONFIG (Cached 15s for zero latency)
// =========================================================================
let lockdownCache: { enabled: boolean; reason: string; cachedAt: number } | null = null;

export async function getPlatformSecurityModeServer(): Promise<{
  lockdownEnabled: boolean;
  reason: string;
}> {
  const now = Date.now();
  if (lockdownCache && now - lockdownCache.cachedAt < 15_000) {
    return { lockdownEnabled: lockdownCache.enabled, reason: lockdownCache.reason };
  }
  try {
    const { data } = await supabaseAdmin
      .from('audit_logs')
      .select('details')
      .eq('target_entity', 'platform_security_config')
      .order('created_at', { ascending: false })
      .limit(1);

    const enabled = Boolean(data?.[0]?.details?.lockdownEnabled);
    const reason = String(data?.[0]?.details?.reason || '');
    lockdownCache = { enabled, reason, cachedAt: now };
    return { lockdownEnabled: enabled, reason };
  } catch {
    return { lockdownEnabled: lockdownCache?.enabled || false, reason: lockdownCache?.reason || '' };
  }
}

export async function setPlatformSecurityModeServer(params: {
  lockdownEnabled: boolean;
  reason?: string;
  actorId: string;
  actorName: string;
}): Promise<void> {
  const cleanReason = sanitizePlainText(params.reason || 'تفعيل وضع الحماية القصوى من قبل المعلم', 240);
  lockdownCache = {
    enabled: params.lockdownEnabled,
    reason: cleanReason,
    cachedAt: Date.now(),
  };
  await supabaseAdmin.from('audit_logs').insert({
    actor_id: normalizeUuid(params.actorId),
    actor_name: params.actorName.slice(0, 140),
    actor_role: 'teacher',
    action_type: params.lockdownEnabled ? 'LOCKDOWN_MODE_ENABLED' : 'LOCKDOWN_MODE_DISABLED',
    target_entity: 'platform_security_config',
    target_id: null,
    details: {
      lockdownEnabled: params.lockdownEnabled,
      reason: cleanReason,
      updatedAt: new Date().toISOString(),
    },
  });
}
