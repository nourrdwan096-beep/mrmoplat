import 'server-only';

import { cookies, headers } from 'next/headers';
import type { NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import { verifyPasswordSecure, isPasswordHash, hashPasswordSecure } from '@/lib/passwordCrypto';
import {
  SESSION_COOKIE_NAME,
  MASTER_COOKIE_NAME,
  DEVICE_BAN_COOKIE_NAME,
  type SessionUserPayload,
  signSessionPayload,
  verifySessionToken,
  signDeviceBanPayload,
} from '@/lib/sessionCrypto';
import {
  type AssistantPermissionsConfig,
  type CourseGranularPermissions,
  type StudentGranularPermissions,
  canAccessCourse,
  hasAnyStudentPermission,
  normalizeAssistantPermissions,
  resolveCoursePermissions,
} from '@/lib/assistantPermissions';

const TEACHER_ID = 'a0000000-0000-4000-8000-000000000001';
const TEACHER_EMAIL = 'mr-mohamedrdwan-eng-langue-99@gmail.mnsa.nour.com';

const revocationCache = new Map<string, { revokedAtMs: number; cachedAt: number }>();

export async function revokeUserSessionsServer(userId: string): Promise<void> {
  const cleanId = (userId || '').trim();
  if (!cleanId) return;
  const nowMs = Date.now();
  revocationCache.set(cleanId, { revokedAtMs: nowMs, cachedAt: nowMs });
  try {
    await supabaseAdmin.from('audit_logs').insert({
      actor_id: cleanId === TEACHER_ID ? null : cleanId,
      actor_name: 'حماية الجلسات',
      actor_role: null,
      action_type: 'SESSION_REVOKED',
      target_entity: 'session_revocation',
      target_id: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleanId)
        ? cleanId
        : null,
      details: { revokedAtMs: nowMs },
    });
  } catch {
    // Non-fatal fallback: in-memory map stays active immediately
  }
}

async function getSessionRevokedBeforeMs(userId: string): Promise<number> {
  const cleanId = (userId || '').trim();
  if (!cleanId) return 0;
  const cached = revocationCache.get(cleanId);
  const nowMs = Date.now();
  if (cached && nowMs - cached.cachedAt < 10_000) {
    return cached.revokedAtMs;
  }
  try {
    const { data } = await supabaseAdmin
      .from('audit_logs')
      .select('details')
      .eq('target_entity', 'session_revocation')
      .eq('target_id', cleanId)
      .order('created_at', { ascending: false })
      .limit(1);

    const revokedAtMs = Number(data?.[0]?.details?.revokedAtMs || 0);
    revocationCache.set(cleanId, { revokedAtMs, cachedAt: nowMs });
    return revokedAtMs;
  } catch {
    return cached?.revokedAtMs || 0;
  }
}

function timingSafeCompare(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bytesA = enc.encode(a);
  const bytesB = enc.encode(b);
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    const ba = i < bytesA.length ? bytesA[i] : 0;
    const bb = i < bytesB.length ? bytesB[i] : 0;
    diff |= ba ^ bb;
  }
  return diff === 0;
}

export function isTeacherEmail(email: string): boolean {
  return email.trim().toLowerCase() === TEACHER_EMAIL.toLowerCase();
}

export async function verifyTeacherCredentialsServer(email: string, password: string): Promise<boolean> {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPass = (password || '').trim();
  if (!cleanPass || cleanEmail !== TEACHER_EMAIL.toLowerCase()) return false;

  const envPlain = process.env.TEACHER_PASSWORD?.trim();
  if (envPlain && timingSafeCompare(cleanPass, envPlain)) {
    return true;
  }

  const envHash = process.env.TEACHER_PASSWORD_HASH?.trim();
  if (envHash && isPasswordHash(envHash)) {
    if (await verifyPasswordSecure(cleanPass, envHash)) {
      return true;
    }
  }

  try {
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('password_hash')
      .eq('id', TEACHER_ID)
      .maybeSingle();

    if (data?.password_hash && isPasswordHash(data.password_hash)) {
      if (await verifyPasswordSecure(cleanPass, data.password_hash)) {
        return true;
      }
    }
  } catch {
    // Fallback cleanly if DB is temporarily unreachable
  }

  return false;
}

export async function isTeacherClaimNeededServer(): Promise<boolean> {
  if (process.env.TEACHER_PASSWORD?.trim()) return false;
  const envHash = process.env.TEACHER_PASSWORD_HASH?.trim();
  if (envHash && isPasswordHash(envHash)) return false;

  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('password_hash')
      .eq('id', TEACHER_ID)
      .maybeSingle();

    if (error || !data) return false;
    return !isPasswordHash(data.password_hash);
  } catch {
    return false;
  }
}

export async function claimTeacherPasswordServer(
  email: string,
  password: string
): Promise<{ success: boolean; message?: string }> {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPass = (password || '').trim();

  if (!isTeacherEmail(cleanEmail)) {
    return { success: false, message: 'غير مصرح.' };
  }
  if (cleanPass.length < 8 || /\s/.test(cleanPass)) {
    return { success: false, message: 'كلمة المرور يجب أن تكون 8 خانات على الأقل وبدون مسافات.' };
  }
  if (!(await isTeacherClaimNeededServer())) {
    return { success: false, message: 'تم تعيين كلمة مرور المعلم مسبقاً.' };
  }

  try {
    const hashed = await hashPasswordSecure(cleanPass);
    const { data: updated, error } = await supabaseAdmin
      .from('profiles')
      .update({ password_hash: hashed })
      .eq('id', TEACHER_ID)
      .or('password_hash.is.null,password_hash.not.like.pbkdf2_sha256$%')
      .select('id')
      .maybeSingle();

    if (error || !updated) {
      return { success: false, message: 'تم تعيين كلمة المرور بالفعل أو تعذر حفظها.' };
    }
    await revokeUserSessionsServer(TEACHER_ID);
    return { success: true };
  } catch {
    return { success: false, message: 'تعذر حفظ كلمة المرور في قاعدة البيانات.' };
  }
}

export async function verifyMasterKeyServer(secretKey: string): Promise<boolean> {
  const cleanKey = (secretKey || '').trim();
  if (!cleanKey) return false;

  const singlePlain = process.env.MASTER_UNLOCK_KEY?.trim();
  if (singlePlain && timingSafeCompare(cleanKey, singlePlain)) {
    return true;
  }

  const multiPlain = (process.env.MASTER_UNLOCK_KEYS || '')
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (multiPlain.some((expected) => timingSafeCompare(cleanKey, expected))) {
    return true;
  }

  const multiHashes = (process.env.MASTER_UNLOCK_HASHES || '')
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter((s) => isPasswordHash(s));
  for (const h of multiHashes) {
    if (await verifyPasswordSecure(cleanKey, h)) {
      return true;
    }
  }

  return verifyTeacherCredentialsServer(TEACHER_EMAIL, cleanKey);
}

async function isHttpsRequest(): Promise<boolean> {
  try {
    const h = await headers();
    const proto = (h.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
    if (proto === 'https') return true;
    if (proto === 'http') return false;
    const ssl = (h.get('x-forwarded-ssl') || '').trim().toLowerCase();
    if (ssl === 'on') return true;
    const origin = (h.get('origin') || h.get('referer') || '').trim().toLowerCase();
    if (origin.startsWith('https://')) return true;
    if (origin.startsWith('http://')) return false;
  } catch {}
  return process.env.NODE_ENV === 'production';
}

function buildCookieOptions(https: boolean, maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: (https ? 'none' : 'lax') as 'none' | 'lax',
    secure: https,
    path: '/',
    maxAge: maxAgeSeconds,
    ...(https ? { partitioned: true } : {}),
  };
}

export function verifySameOriginRequest(req: NextRequest): boolean {
  const fetchSite = (req.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return false;
  }

  const hostHeader = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  const allowedHosts = new Set<string>();
  if (hostHeader) allowedHosts.add(hostHeader);
  if (process.env.APP_URL) {
    try {
      allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
    } catch {}
  }

  const origin = (req.headers.get('origin') || '').trim();
  if (origin) {
    if (origin === 'null') return false;
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return allowedHosts.size > 0 && allowedHosts.has(originHost);
    } catch {
      return false;
    }
  }

  const referer = (req.headers.get('referer') || '').trim();
  if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      return allowedHosts.size > 0 && allowedHosts.has(refHost);
    } catch {
      return false;
    }
  }

  // If both Origin and Referer are absent on cookie-authenticated mutations,
  // only allow verified same-origin / same-site fetch metadata (do not trust custom header alone when cookies exist).
  if (fetchSite === 'same-origin' || fetchSite === 'same-site') {
    return true;
  }
  const hasSessionCookie = req.cookies.getAll(SESSION_COOKIE_NAME).some((c) => Boolean(c.value));
  return !hasSessionCookie;
}

export function getTeacherProfilePayload() {
  return {
    id: TEACHER_ID,
    fullName: 'مستر / محمد رضوان',
    email: TEACHER_EMAIL,
    phone: '01552191172',
    parentPhone: '',
    carrier: 'Vodafone' as const,
    role: 'teacher' as const,
    stage: 'high' as const,
    educationType: 'general' as const,
    grade: 3 as const,
    status: 'active' as const,
    walletBalance: 0,
    registeredDevices: [{ id: '1', name: 'Master Device (Primary)', isPrimary: true, lastActive: 'الآن' }],
  };
}

export async function setServerSessionCookie(user: {
  id: string;
  role: 'student' | 'teacher' | 'assistant' | 'super_admin';
  email: string;
  fullName: string;
  status: string;
}): Promise<void> {
  const maxAgeSeconds = 60 * 60 * 24 * 7; // 7 days
  const nowMs = Date.now();
  const payload: SessionUserPayload = {
    id: user.id,
    role: user.role,
    email: user.email,
    fullName: user.fullName,
    status: user.status,
    iat: nowMs,
    exp: nowMs + maxAgeSeconds * 1000,
  };

  const token = await signSessionPayload(payload);
  const https = await isHttpsRequest();
  const cookieStore = await cookies();
  (cookieStore.set as any)(SESSION_COOKIE_NAME, token, buildCookieOptions(https, maxAgeSeconds));
}

export async function setMasterUnlockCookie(): Promise<void> {
  const maxAgeSeconds = 60 * 60 * 2; // 2 hours
  const payload: SessionUserPayload = {
    id: TEACHER_ID,
    role: 'teacher',
    email: TEACHER_EMAIL,
    fullName: 'MASTER_UNLOCK',
    status: 'unlocked',
    exp: Date.now() + maxAgeSeconds * 1000,
  };
  const token = await signSessionPayload(payload);
  const https = await isHttpsRequest();
  const cookieStore = await cookies();
  (cookieStore.set as any)(MASTER_COOKIE_NAME, token, buildCookieOptions(https, maxAgeSeconds));
}

export async function isMasterUnlockVerified(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const allTokens = cookieStore.getAll(MASTER_COOKIE_NAME).map((c) => c.value).filter(Boolean);
    for (const token of allTokens) {
      const verified = await verifySessionToken(token);
      if (
        verified &&
        verified.status === 'unlocked' &&
        (verified.role === 'teacher' || verified.role === 'super_admin')
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export async function clearServerSessionCookie(): Promise<void> {
  const https = await isHttpsRequest();
  const cookieStore = await cookies();
  const clearOpts = buildCookieOptions(https, 0);
  (cookieStore.set as any)(SESSION_COOKIE_NAME, '', clearOpts);
  (cookieStore.set as any)(MASTER_COOKIE_NAME, '', clearOpts);
  (cookieStore.set as any)('mr_radwan_role', '', { ...clearOpts, httpOnly: false });
  (cookieStore.set as any)('mr_radwan_user', '', { ...clearOpts, httpOnly: false });
}

export async function buildHardwareBanCookieOpts(maxAgeSeconds: number) {
  const https = await isHttpsRequest();
  return buildCookieOptions(https, maxAgeSeconds);
}

export async function setHardwareBanCookieServer(params: {
  serial: string;
  fingerprint: string;
  reason: string;
}): Promise<void> {
  const maxAgeSeconds = 60 * 60 * 24 * 365 * 5;
  const token = await signDeviceBanPayload(params);
  const https = await isHttpsRequest();
  const cookieStore = await cookies();
  (cookieStore.set as any)(DEVICE_BAN_COOKIE_NAME, token, buildCookieOptions(https, maxAgeSeconds));
}

export async function clearHardwareBanCookieServer(): Promise<void> {
  const https = await isHttpsRequest();
  const cookieStore = await cookies();
  const clearOpts = buildCookieOptions(https, 0);
  (cookieStore.set as any)(DEVICE_BAN_COOKIE_NAME, '', clearOpts);
}

export interface VerifiedServerSession extends SessionUserPayload {
  isStaff: boolean;
  isTeacher: boolean;
  assistantPermissions?: Record<string, any> | null;
  assistantMatrix?: AssistantPermissionsConfig | null;
}

export async function getServerSession(): Promise<VerifiedServerSession | null> {
  try {
    const cookieStore = await cookies();
    const rawTokens = cookieStore.getAll(SESSION_COOKIE_NAME).map((c) => c.value).filter(Boolean);
    let payload: SessionUserPayload | null = null;
    for (const token of rawTokens) {
      const candidate = await verifySessionToken(token);
      if (candidate && (!payload || (candidate.iat || 0) >= (payload.iat || 0))) {
        payload = candidate;
      }
    }
    if (!payload) return null;

    const revokedBeforeMs = await getSessionRevokedBeforeMs(payload.id);
    if (revokedBeforeMs > 0 && (!payload.iat || payload.iat < revokedBeforeMs)) {
      return null;
    }

    if (payload.role === 'teacher' || payload.role === 'super_admin') {
      return {
        ...payload,
        isStaff: true,
        isTeacher: true,
        assistantPermissions: null,
        assistantMatrix: null,
      };
    }

    if (payload.role === 'assistant') {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('id, role, is_frozen, status')
        .eq('id', payload.id)
        .maybeSingle();

      if (!prof || prof.role !== 'assistant' || prof.is_frozen || prof.status === 'banned') {
        return null;
      }

      const [{ data: perm }, { data: matrixLogs }] = await Promise.all([
        supabaseAdmin
          .from('assistant_permissions')
          .select('*')
          .eq('assistant_id', payload.id)
          .maybeSingle(),
        supabaseAdmin
          .from('audit_logs')
          .select('details')
          .eq('target_entity', 'assistant_permissions_matrix')
          .eq('target_id', payload.id)
          .order('created_at', { ascending: false })
          .limit(1),
      ]);

      const rawLegacy = perm || {
        can_manage_students: false,
        can_approve_registrations: false,
        can_view_student_passwords: false,
        can_manage_all_courses: false,
        assigned_course_ids: [],
        can_handle_academic_support: false,
        can_handle_technical_support: false,
        can_review_homework: false,
        can_publish_announcements: false,
        can_send_messages: false,
      };

      const matrixOverride =
        (perm as any)?.permissions_matrix ||
        matrixLogs?.[0]?.details ||
        null;

      const assistantMatrix = normalizeAssistantPermissions(rawLegacy, matrixOverride);

      return {
        ...payload,
        isStaff: true,
        isTeacher: false,
        assistantPermissions: rawLegacy,
        assistantMatrix,
      };
    }

    // Student verification against DB status
    if (payload.role === 'student') {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('id, status, role')
        .eq('id', payload.id)
        .maybeSingle();

      if (!prof || prof.status === 'banned' || prof.status === 'rejected') {
        return null;
      }

      return {
        ...payload,
        status: prof.status || payload.status,
        isStaff: false,
        isTeacher: false,
        assistantPermissions: null,
        assistantMatrix: null,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function canAssistantAccessCoursePerm(
  session: VerifiedServerSession | null,
  courseId: string,
  permKey: keyof CourseGranularPermissions
): boolean {
  if (!session || !session.isStaff) return false;
  if (session.isTeacher) return true;
  if (!session.assistantMatrix || !courseId) return false;
  if (!canAccessCourse(session.assistantMatrix, courseId)) return false;
  const resolved = resolveCoursePermissions(session.assistantMatrix, courseId);
  return Boolean(resolved[permKey]);
}

export function canAssistantAccessAnyCoursePerm(
  session: VerifiedServerSession | null,
  courseId: string,
  permKeys: Array<keyof CourseGranularPermissions>
): boolean {
  if (!session || !session.isStaff) return false;
  if (session.isTeacher) return true;
  if (!session.assistantMatrix || !courseId) return false;
  if (!canAccessCourse(session.assistantMatrix, courseId)) return false;
  const resolved = resolveCoursePermissions(session.assistantMatrix, courseId);
  return permKeys.some((k) => Boolean(resolved[k]));
}

export function hasAssistantStudentPerm(
  session: VerifiedServerSession | null,
  permKey: keyof StudentGranularPermissions
): boolean {
  if (!session || !session.isStaff) return false;
  if (session.isTeacher) return true;
  if (!session.assistantMatrix) return false;
  return Boolean(session.assistantMatrix.studentPermissions?.[permKey]);
}

export function hasAnyAssistantStudentAccess(
  session: VerifiedServerSession | null
): boolean {
  if (!session || !session.isStaff) return false;
  if (session.isTeacher) return true;
  return hasAnyStudentPermission(session.assistantMatrix?.studentPermissions);
}

export async function requireTeacherSession(): Promise<VerifiedServerSession | null> {
  const session = await getServerSession();
  if (!session || !session.isTeacher) return null;
  return session;
}

export async function requireStaffSession(): Promise<VerifiedServerSession | null> {
  const session = await getServerSession();
  if (!session || !session.isStaff) return null;
  return session;
}

export async function requireStudentOrStaffSession(targetStudentId?: string | null): Promise<VerifiedServerSession | null> {
  const session = await getServerSession();
  if (!session) return null;
  if (session.isStaff) return session;
  if (session.role === 'student' && session.status === 'active') {
    if (!targetStudentId || session.id === targetStudentId.trim()) {
      return session;
    }
  }
  return null;
}
