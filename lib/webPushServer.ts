import 'server-only';

import webpush from 'web-push';
import { createHash } from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  AssistantPermissionsConfig,
  StudentGranularPermissions,
  canAccessCourse,
  normalizeAssistantPermissions,
} from '@/lib/assistantPermissions';

const VAPID_ENTITY = 'web_push_vapid_config';
const SUBSCRIPTION_ENTITY = 'web_push_subscription';
const TEACHER_ID = 'a0000000-0000-4000-8000-000000000001';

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
        .order('created_at', { ascending: false })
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

      const generated = webpush.generateVAPIDKeys();
      const newKeys: StoredVapidKeys = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject: envSubject,
      };

      await supabaseAdmin.from('audit_logs').insert([
        {
          id: crypto.randomUUID(),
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
      const generated = webpush.generateVAPIDKeys();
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

function endpointHash(endpoint: string): string {
  return createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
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

  const epHash = endpointHash(params.subscription.endpoint);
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
        id: crypto.randomUUID(),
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

async function deliverToSubscriptionRows(
  rows: Array<{ id: string; details: any }>,
  payload: WebPushPayload
): Promise<{ sent: number; removed: number }> {
  if (!rows || rows.length === 0) return { sent: 0, removed: 0 };

  const keys = await getOrCreateVapidKeys();
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);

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
      const sub = {
        endpoint: row.details.endpoint,
        expirationTime: row.details.expirationTime ?? null,
        keys: row.details.keys,
      };
      try {
        await webpush.sendNotification(sub, notificationBody, {
          TTL: 60 * 60 * 24, // 24 hours so offline phones receive it as soon as they reconnect
          urgency: 'high',
        });
        sent += 1;
      } catch (err: any) {
        const statusCode = err?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(row.id);
        } else {
          console.warn('webpush delivery non-fatal warning:', statusCode || err?.message);
        }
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
