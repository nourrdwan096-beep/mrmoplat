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
