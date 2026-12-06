import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import { requireStudentOrStaffSession, verifySameOriginRequest } from '@/lib/serverAuth';
import { bindCoursePrimaryDeviceServer } from '@/app/actions/studentActions';
import { checkAndConsumeRateLimit, isValidUuid } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// GET: Fetch all active enrolled course IDs for authenticated student (or target student for staff)
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get('studentId');

    const session = await requireStudentOrStaffSession(studentId);
    if (!session) {
      return NextResponse.json({ success: false, enrolledCourseIds: [], error: 'Unauthorized' }, { status: 401 });
    }

    const targetStudentId =
      session.isStaff && studentId?.trim() && isValidUuid(studentId) ? studentId.trim() : session.id;

    if (!isValidUuid(targetStudentId)) {
      return NextResponse.json({ success: false, enrolledCourseIds: [], error: 'Invalid studentId' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('course_enrollments')
      .select('course_id, is_active, payment_method, enrolled_at')
      .eq('student_id', targetStudentId)
      .eq('is_active', true);

    if (error) {
      console.error('API /api/student/enrollments GET error:', error);
      return NextResponse.json({ success: false, enrolledCourseIds: [], error: error.message });
    }

    const ids = Array.from(new Set((data || []).map(r => r.course_id)));
    return NextResponse.json({ success: true, enrolledCourseIds: ids, enrollments: data || [] });
  } catch (err: any) {
    console.error('API /api/student/enrollments exception:', err);
    return NextResponse.json({ success: false, enrolledCourseIds: [], error: err?.message });
  }
}

// POST: Add or update an enrollment (students can self-enroll ONLY in explicitly free courses)
export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, message: 'Forbidden origin' }, { status: 403 });
    }
    const body = await req.json();
    const { studentId, courseId, paymentMethod = 'free', amountPaid = 0, deviceContext } = body;

    if (!courseId || !isValidUuid(courseId)) {
      return NextResponse.json({ success: false, message: 'Invalid courseId' }, { status: 400 });
    }

    const session = await requireStudentOrStaffSession(studentId);
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'student_enroll_post',
      identifier: session.id,
      maxAttempts: 40,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json({ success: false, message: 'تم تجاوز حد الطلبات المؤقت' }, { status: 429 });
    }

    const cleanStudentId =
      session.isStaff && studentId?.trim() && isValidUuid(studentId) ? studentId.trim() : session.id;
    const cleanCourseId = courseId.trim();

    if (!session.isStaff) {
      const { data: courseRow } = await supabaseAdmin
        .from('courses')
        .select('is_free, price')
        .eq('id', cleanCourseId)
        .maybeSingle();

      if (!courseRow || !(courseRow.is_free === true || Number(courseRow.price) === 0)) {
        return NextResponse.json(
          { success: false, message: 'هذا الكورس مدفوع ويتطلب كود تفعيل معتمد من المعلم' },
          { status: 403 }
        );
      }
    }

    const { data: existing } = await supabaseAdmin
      .from('course_enrollments')
      .select('id')
      .eq('student_id', cleanStudentId)
      .eq('course_id', cleanCourseId)
      .maybeSingle();

    const finalMethod = session.isStaff ? paymentMethod : 'free';
    const finalPaid = session.isStaff ? (Number(amountPaid) || 0) : 0;

    if (existing) {
      await supabaseAdmin
        .from('course_enrollments')
        .update({
          is_active: true,
          payment_method: finalMethod,
          amount_paid: finalPaid,
          enrolled_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
    } else {
      await supabaseAdmin
        .from('course_enrollments')
        .insert({
          id: crypto.randomUUID(),
          student_id: cleanStudentId,
          course_id: cleanCourseId,
          payment_method: finalMethod,
          amount_paid: finalPaid,
          is_active: true,
          enrolled_at: new Date().toISOString(),
        });
    }

    const devMeta = await bindCoursePrimaryDeviceServer(
      cleanStudentId,
      cleanCourseId,
      deviceContext,
      finalMethod
    ).catch(() => ({ maxDevices: 3, isUnlimited: false }));

    if (!existing) {
      try {
        const { dispatchPushSafely, sendPushToUsers } = await import('@/lib/webPushServer');
        const { data: cRow } = await supabaseAdmin
          .from('courses')
          .select('title')
          .eq('id', cleanCourseId)
          .maybeSingle();
        const cTitle = cRow?.title || 'الكورس التعليمي';
        await dispatchPushSafely(
          sendPushToUsers([cleanStudentId], {
            title: 'تم فتح الكورس على حسابك 🎓',
            body: `أصبح بإمكانك الآن دخول "${cTitle}" ومتابعة المحاضرات والملازم.`,
            url: `/courses/${cleanCourseId}`,
            tag: `enrolled_${cleanCourseId}_${cleanStudentId}`,
          })
        );
      } catch {}
    }

    return NextResponse.json({
      success: true,
      courseId: cleanCourseId,
      courseMaxDevices: devMeta.maxDevices,
    });
  } catch (err: any) {
    console.error('API /api/student/enrollments POST exception:', err);
    return NextResponse.json({ success: false, message: err?.message }, { status: 500 });
  }
}
