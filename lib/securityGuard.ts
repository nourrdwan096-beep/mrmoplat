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

/**
 * Extracts best-effort client IP from forwarded headers in Next.js API routes or Server Actions.
 */
export async function getClientIpAddress(req?: NextRequest | Request): Promise<string> {
  try {
    const h = req ? req.headers : await headers();
    const cfIp = h.get('cf-connecting-ip')?.trim();
    if (cfIp) return cfIp.slice(0, 48);
    const xForwardedFor = h.get('x-forwarded-for');
    if (xForwardedFor) {
      const first = xForwardedFor.split(',')[0]?.trim();
      if (first) return first.slice(0, 48);
    }
    const realIp = h.get('x-real-ip')?.trim();
    if (realIp) return realIp.slice(0, 48);
  } catch {}
  return 'unknown';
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
