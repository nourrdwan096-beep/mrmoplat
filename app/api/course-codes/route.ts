import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  getServerSession,
  requireStaffSession,
  verifySameOriginRequest,
  canAssistantAccessCoursePerm,
  canAssistantAccessAnyCoursePerm,
  setHardwareBanCookieServer,
} from '@/lib/serverAuth';
import { checkAndConsumeRateLimit, isValidUuid, recordIntrusionSignal } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// GET: Fetch codes for a specific course or allowed courses (staff-only + granular perm check)
export async function GET(req: NextRequest) {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      const session = await getServerSession();
      if (session && session.role === 'student') {
        const intr = await recordIntrusionSignal({
          signal: 'PRIVILEGE_ESCALATION_ATTEMPT',
          reason: `محاولة غير مشروعة من (${session.fullName}) لسحب أكواد تفعيل الكورسات الخاصة بالإدارة`,
          actorId: session.id,
          actorName: session.fullName,
          actorRole: session.role,
          req,
        }).catch(() => ({ autoBanned: false, serial: '' }));
        if (intr.autoBanned) {
          await setHardwareBanCookieServer({
            serial: intr.serial || 'SN-MR-PRIV',
            fingerprint: intr.serial || session.id,
            reason: 'محاولة سحب أكواد التفعيل الخاصة بالمنصة',
          }).catch(() => {});
        }
      }
      return NextResponse.json({ success: false, error: 'Unauthorized', codes: [] }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get('courseId');

    if (courseId && !isValidUuid(courseId)) {
      return NextResponse.json({ success: false, error: 'Invalid courseId', codes: [] }, { status: 400 });
    }

    if (!staff.isTeacher && courseId) {
      if (!canAssistantAccessAnyCoursePerm(staff, courseId, ['canGenerateCodes', 'canViewCourseStudents'])) {
        return NextResponse.json({ success: false, error: 'Forbidden', codes: [] }, { status: 403 });
      }
    }

    let query = supabaseAdmin
      .from('course_activation_codes')
      .select('*, courses(id, title, price)')
      .order('created_at', { ascending: false });

    if (courseId) {
      query = query.eq('course_id', courseId);
    } else if (!staff.isTeacher && !staff.assistantMatrix?.canManageAllCourses) {
      const allowed = (staff.assistantMatrix?.assignedCourseIds || []).filter((cid) =>
        canAssistantAccessAnyCoursePerm(staff, cid, ['canGenerateCodes', 'canViewCourseStudents'])
      );
      if (allowed.length === 0) {
        return NextResponse.json({ success: true, codes: [] });
      }
      query = query.in('course_id', allowed);
    }

    const { data, error } = await query;

    if (error) {
      console.warn('API /api/course-codes GET error:', error.message);
      return NextResponse.json({ success: false, error: error.message, codes: [] }, { status: 200 });
    }

    return NextResponse.json({ success: true, codes: data || [] });
  } catch (err: any) {
    console.error('API /api/course-codes GET fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message, codes: [] }, { status: 200 });
  }
}

// POST: Insert or Upsert activation codes (staff-only + canGenerateCodes check)
export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }
    const staff = await requireStaffSession();
    if (!staff) {
      const session = await getServerSession();
      if (session && session.role === 'student') {
        const intr = await recordIntrusionSignal({
          signal: 'PRIVILEGE_ESCALATION_ATTEMPT',
          reason: `محاولة تزوير وإضافة أكواد تفعيل كورسات بدون صلاحية (${session.fullName})`,
          actorId: session.id,
          actorName: session.fullName,
          actorRole: session.role,
          req,
        }).catch(() => ({ autoBanned: false, serial: '' }));
        if (intr.autoBanned) {
          await setHardwareBanCookieServer({
            serial: intr.serial || 'SN-MR-PRIV',
            fingerprint: intr.serial || session.id,
            reason: 'محاولة تزوير وإصدار أكواد تفعيل غير مشروعة',
          }).catch(() => {});
        }
      }
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'course_codes_post',
      identifier: staff.id,
      maxAttempts: 25,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'تم تجاوز حد الطلبات المؤقت' }, { status: 429 });
    }

    const body = await req.json();
    const codes = Array.isArray(body?.codes) ? body.codes.slice(0, 200) : [];

    if (codes.length === 0) {
      return NextResponse.json({ success: false, message: 'No codes provided' }, { status: 400 });
    }

    for (const c of codes) {
      const cid = c.courseId || c.course_id;
      const codeStr = typeof c.code === 'string' ? c.code.trim() : '';
      if (!isValidUuid(cid) || (c.id && !isValidUuid(c.id)) || codeStr.length < 4 || codeStr.length > 64) {
        return NextResponse.json({ success: false, error: 'Invalid code UUID or format' }, { status: 400 });
      }
    }

    if (!staff.isTeacher) {
      for (const c of codes) {
        const cid = c.courseId || c.course_id;
        if (!cid || !canAssistantAccessCoursePerm(staff, cid, 'canGenerateCodes')) {
          return NextResponse.json({ success: false, error: 'غير مصرح للمساعد بإصدار أكواد لهذا الكورس' }, { status: 403 });
        }
      }
    }

    const payload = codes.map((c: any) => ({
      id: c.id || crypto.randomUUID(),
      course_id: c.courseId || c.course_id,
      code: String(c.code).trim().toUpperCase().slice(0, 64),
      batch_name: String(c.batchName || c.batch_name || 'دفعة عامة').slice(0, 150),
      is_used: Boolean(c.isUsed || c.is_used || false),
      created_by: staff.id,
    }));

    const { data, error } = await supabaseAdmin
      .from('course_activation_codes')
      .upsert(payload, { onConflict: 'id' })
      .select();

    if (error) {
      console.warn('API /api/course-codes POST error:', error.message);
      return NextResponse.json({ success: false, error: error.message }, { status: 200 });
    }

    try {
      await supabaseAdmin.from('audit_logs').insert([{
        actor_id: staff.id,
        actor_name: staff.fullName,
        actor_role: staff.role,
        action_type: 'GENERATE_ACTIVATION_CODES',
        target_entity: 'course_activation_codes',
        target_id: payload[0]?.course_id || null,
        details: { count: payload.length, batchName: payload[0]?.batch_name },
      }]);
    } catch {}

    return NextResponse.json({ success: true, inserted: data?.length || payload.length, data });
  } catch (err: any) {
    console.error('API /api/course-codes POST fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message }, { status: 200 });
  }
}

// DELETE: Remove an activation code by ID (staff-only + canDeleteCodes check)
export async function DELETE(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }
    const staff = await requireStaffSession();
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id || !isValidUuid(id)) {
      return NextResponse.json({ success: false, message: 'Valid Code ID is required' }, { status: 400 });
    }

    const { data: codeRow } = await supabaseAdmin
      .from('course_activation_codes')
      .select('id, course_id, code')
      .eq('id', id)
      .maybeSingle();

    if (!staff.isTeacher) {
      if (!codeRow?.course_id || !canAssistantAccessCoursePerm(staff, codeRow.course_id, 'canDeleteCodes')) {
        return NextResponse.json({ success: false, error: 'غير مصرح للمساعد بحذف أكواد هذا الكورس' }, { status: 403 });
      }
    }

    const { error } = await supabaseAdmin
      .from('course_activation_codes')
      .delete()
      .eq('id', id);

    if (error) {
      console.warn('API /api/course-codes DELETE error:', error.message);
      return NextResponse.json({ success: false, error: error.message }, { status: 200 });
    }

    try {
      await supabaseAdmin.from('audit_logs').insert([{
        actor_id: staff.id,
        actor_name: staff.fullName,
        actor_role: staff.role,
        action_type: 'DELETE_ACTIVATION_CODE',
        target_entity: 'course_activation_codes',
        target_id: id,
        details: { courseId: codeRow?.course_id, code: codeRow?.code },
      }]);
    } catch {}

    return NextResponse.json({ success: true, deletedId: id });
  } catch (err: any) {
    console.error('API /api/course-codes DELETE fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message }, { status: 200 });
  }
}
