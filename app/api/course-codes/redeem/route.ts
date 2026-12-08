import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import { requireStudentOrStaffSession, verifySameOriginRequest } from '@/lib/serverAuth';
import { bindCoursePrimaryDeviceServer } from '@/app/actions/studentActions';
import {
  applyAdaptiveTarpit,
  checkAndConsumeRateLimit,
  getClientIpAddress,
  isValidUuid,
  recordIntrusionSignal,
  resetAdaptiveTarpit,
} from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, message: 'Forbidden origin' }, { status: 403 });
    }
    const body = await req.json();
    const rawCode = body?.code;
    const studentId = body?.studentId;
    const targetCourseId = body?.targetCourseId;
    const studentInfo = body?.studentInfo || {};
    const deviceContext = body?.deviceContext || undefined;

    const session = await requireStudentOrStaffSession(studentId);
    if (!session) {
      return NextResponse.json({
        success: false,
        message: 'يجب تسجيل الدخول كطالب أولاً لتفعيل الكود.'
      }, { status: 401 });
    }

    if (targetCourseId && (typeof targetCourseId !== 'string' || !isValidUuid(targetCourseId))) {
      return NextResponse.json({
        success: false,
        message: 'معرف الكورس غير صالح.'
      }, { status: 400 });
    }

    const ip = await getClientIpAddress(req);
    const [userRl, ipRl] = await Promise.all([
      checkAndConsumeRateLimit({
        scope: 'redeem_code_user',
        identifier: session.id,
        maxAttempts: 8,
        windowMs: 15 * 60 * 1000,
        blockDurationMs: 15 * 60 * 1000,
        persistToAudit: true,
        alertOnBlock: true,
        alertTitle: 'محاولات متكررة لتخمين أكواد التفعيل',
        actorId: session.id,
        actorName: session.fullName,
        actorRole: session.role,
        req,
      }),
      checkAndConsumeRateLimit({
        scope: 'redeem_code_ip',
        identifier: ip,
        maxAttempts: 18,
        windowMs: 15 * 60 * 1000,
        blockDurationMs: 15 * 60 * 1000,
        persistToAudit: false,
        alertOnBlock: true,
        alertTitle: 'محاولات تخمين أكواد تفعيل من عنوان شبكة واحد',
        actorId: session.id,
        actorName: session.fullName,
        actorRole: session.role,
        req,
      }),
    ]);
    if (!userRl.allowed || !ipRl.allowed) {
      const waitSec = Math.max(userRl.retryAfterSeconds, ipRl.retryAfterSeconds, 60);
      await recordIntrusionSignal({
        signal: 'SCRAPING_BURST_AFTER_429',
        reason: 'استمرار محاولات تخمين أكواد الشحن بعد تجاوز حد الأمان',
        actorId: session.id,
        actorName: session.fullName,
        actorRole: session.role,
        device: {
          primaryFingerprint: deviceContext?.primaryFingerprint,
          deviceSerial: deviceContext?.deviceSerial,
          hardwareCoreId: deviceContext?.hardwareCoreId,
        },
        req,
      });
      return NextResponse.json({
        success: false,
        message: `تم رصد محاولات إدخال خاطئة متكررة. يرجى الانتظار ${waitSec} ثانية ثم إعادة المحاولة.`
      }, { status: 429 });
    }

    if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
      return NextResponse.json({
        success: false,
        message: 'يرجى إدخال كود التفعيل المطبوع بشكل صحيح.'
      }, { status: 400 });
    }

    const cleanCode = rawCode.trim().toUpperCase().replace(/\s+/g, '').slice(0, 64);
    const cleanStudentId = session.isStaff && studentId?.trim() && isValidUuid(studentId) ? studentId.trim() : session.id;

    // 1. Fetch code record with course info using supabaseAdmin
    const { data: codeRecord, error: codeError } = await supabaseAdmin
      .from('course_activation_codes')
      .select('*, courses(id, title, price, is_free)')
      .ilike('code', cleanCode)
      .maybeSingle();

    if (codeError) {
      console.error('API redeem code error:', codeError);
      return NextResponse.json({
        success: false,
        message: 'حدث خطأ أثناء فحص الكود في قاعدة البيانات. يرجى المحاولة مرة أخرى.'
      }, { status: 500 });
    }

    if (!codeRecord) {
      await applyAdaptiveTarpit('redeem_code', session.id);
      return NextResponse.json({
        success: false,
        message: 'كود التفعيل غير صحيح أو غير مسجل بالمنصة. يرجى التأكد من كتابة الكود بدقة ومطابقته للبطاقة المطبوعة.'
      }, { status: 404 });
    }

    resetAdaptiveTarpit('redeem_code', session.id);

    const courseData = codeRecord.courses || null;
    const codeCourseId = codeRecord.course_id;
    const courseTitle = courseData?.title || 'الكورس التعليمي';
    const coursePrice = Number(courseData?.price) || 0;

    // 2. Strict Cross-Course Guard:
    // If targetCourseId is provided, code MUST match the target course!
    if (targetCourseId && typeof targetCourseId === 'string' && targetCourseId.trim()) {
      const cleanTargetId = targetCourseId.trim();
      if (cleanTargetId !== codeCourseId) {
        return NextResponse.json({
          success: false,
          message: `عذراً، هذا الكود مطبوع ومخصص لكورس (${courseTitle}) ولا يمكن استخدامه لتفعيل هذا الكورس المطلوب! يرجى إدخال الكود في صفحة الكورس المخصص له.`
        }, { status: 400 });
      }
    }

    // 3. Check if already used
    if (codeRecord.is_used) {
      // Check if already used by THIS student
      if (codeRecord.used_by_student_id === cleanStudentId) {
        // Ensure their enrollment in course_enrollments is active
        const { data: existingEnrollment } = await supabaseAdmin
          .from('course_enrollments')
          .select('id, is_active')
          .eq('student_id', cleanStudentId)
          .eq('course_id', codeCourseId)
          .maybeSingle();

        if (existingEnrollment) {
          if (!existingEnrollment.is_active) {
            await supabaseAdmin
              .from('course_enrollments')
              .update({ is_active: true })
              .eq('id', existingEnrollment.id);
          }
        } else {
          await supabaseAdmin
            .from('course_enrollments')
            .insert({
              id: crypto.randomUUID(),
              student_id: cleanStudentId,
              course_id: codeCourseId,
              payment_method: 'activation_code',
              amount_paid: coursePrice,
              is_active: true,
              enrolled_at: new Date().toISOString(),
            });
        }

        const devMeta = await bindCoursePrimaryDeviceServer(cleanStudentId, codeCourseId, deviceContext, 'activation_code').catch(() => ({ maxDevices: 3, isUnlimited: false }));

        return NextResponse.json({
          success: true,
          alreadyEnrolled: true,
          courseId: codeCourseId,
          courseTitle,
          courseMaxDevices: devMeta.maxDevices,
          message: `هذا الكود مفعل بالفعل ومسجل على حسابك في (${courseTitle}). جميع المحاضرات مفتوحة لك.`
        });
      }

      return NextResponse.json({
        success: false,
        message: 'عذراً، تم استخدام وتفعيل هذا الكود مسبقاً من قِبل طالب آخر! كل كود مخصص لطالب واحد فقط.'
      }, { status: 400 });
    }

    // 4. Check if assigned to specific student
    const batchName = codeRecord.batch_name || '';
    if (batchName.includes('[مخصص:')) {
      const match = batchName.match(/\[مخصص:\s*([^\]]+)\]/);
      if (match && match[1]) {
        const assignedName = match[1].trim();
        const incomingName = (studentInfo.fullName || '').trim();
        if (assignedName && incomingName && !incomingName.includes(assignedName) && !assignedName.includes(incomingName)) {
          return NextResponse.json({
            success: false,
            message: `هذا الكود مخصص رسمياً للطالب (${assignedName}) ولا يتطابق مع بيانات حسابك.`
          }, { status: 403 });
        }
      }
    }

    // 5. Atomic Activation (Compare-And-Set): Claim code ONLY if is_used is still false
    const nowIso = new Date().toISOString();
    const { data: claimedCode, error: updateCodeErr } = await supabaseAdmin
      .from('course_activation_codes')
      .update({
        is_used: true,
        used_by_student_id: cleanStudentId,
        used_at: nowIso,
      })
      .eq('id', codeRecord.id)
      .eq('is_used', false)
      .select('id')
      .maybeSingle();

    if (updateCodeErr) {
      console.error('Error updating code:', updateCodeErr);
      return NextResponse.json({
        success: false,
        message: 'حدث خطأ أثناء اعتماد الكود. يرجى إعادة المحاولة.'
      }, { status: 500 });
    }

    if (!claimedCode) {
      return NextResponse.json({
        success: false,
        message: 'عذراً، تم استخدام هذا الكود للتو في طلب آخر. كل كود مخصص لطالب واحد فقط.'
      }, { status: 409 });
    }

    // 6. Enroll student in course_enrollments
    const { data: existingEnrollment } = await supabaseAdmin
      .from('course_enrollments')
      .select('id')
      .eq('student_id', cleanStudentId)
      .eq('course_id', codeCourseId)
      .maybeSingle();

    if (existingEnrollment) {
      await supabaseAdmin
        .from('course_enrollments')
        .update({
          is_active: true,
          payment_method: 'activation_code',
          amount_paid: coursePrice,
          enrolled_at: nowIso,
        })
        .eq('id', existingEnrollment.id);
    } else {
      await supabaseAdmin
        .from('course_enrollments')
        .insert({
          id: crypto.randomUUID(),
          student_id: cleanStudentId,
          course_id: codeCourseId,
          payment_method: 'activation_code',
          amount_paid: coursePrice,
          is_active: true,
          enrolled_at: nowIso,
        });
    }

    // 7. Insert wallet transaction record
    try {
      await supabaseAdmin
        .from('wallet_transactions')
        .insert({
          id: crypto.randomUUID(),
          student_id: cleanStudentId,
          amount: coursePrice,
          transaction_type: 'activation_code',
          status: 'completed',
          notes: `تفعيل كود (${cleanCode}) لكورس: ${courseTitle}`,
          created_at: nowIso,
        });
    } catch (txErr) {
      console.warn('Wallet tx insert non-fatal error:', txErr);
    }

    // 8. Create notification for the student
    try {
      await supabaseAdmin
        .from('student_notifications')
        .insert({
          id: crypto.randomUUID(),
          student_id: cleanStudentId,
          title: '🎉 تم تفعيل الكورس بنجاح!',
          message: `تم تفعيل اشتراكك في (${courseTitle}) عبر كود التفعيل المعتمد بنجاح. يمكنك الآن مشاهدة جميع المحاضرات واستعراض الملازم والامتحانات.`,
          type: 'course_enrolled',
          link: `/courses/${codeCourseId}`,
          is_read: false,
          created_at: nowIso,
        });
    } catch (notifErr) {
      console.warn('Notification insert non-fatal error:', notifErr);
    }

    // 9. Lock activation device as Device #1 (Primary - undeletable) for this course
    const devMeta = await bindCoursePrimaryDeviceServer(cleanStudentId, codeCourseId, deviceContext, 'activation_code').catch(() => ({ maxDevices: 3, isUnlimited: false }));

    // 10. Real Background Web Push notifications (Student + Teacher)
    try {
      const { dispatchPushSafely, sendPushToUsers } = await import('@/lib/webPushServer');
      const studentLabel = (studentInfo?.fullName || session.fullName || 'طالب').trim();
      await dispatchPushSafely(
        Promise.allSettled([
          sendPushToUsers([cleanStudentId], {
            title: 'تم تفعيل الكورس بنجاح 🎉',
            body: `تم فتح محتوى "${courseTitle}" لك بالكامل! يمكنك المذاكرة الآن.`,
            url: `/courses/${codeCourseId}`,
            tag: `course_enrolled_${codeCourseId}_${cleanStudentId}`,
          }),
          sendPushToUsers(['a0000000-0000-4000-8000-000000000001'], {
            title: 'اشتراك كورس جديد بكود تفعيل 💳',
            body: `فعّل الطالب "${studentLabel}" الاشتراك في كورس "${courseTitle}" بكود (${cleanCode}).`,
            url: '/teacher/codes',
            tag: `teacher_enroll_${codeRecord.id}`,
          }),
        ])
      );
    } catch {}

    return NextResponse.json({
      success: true,
      courseId: codeCourseId,
      courseTitle,
      courseMaxDevices: devMeta.maxDevices,
      message: `تم تفعيل كورس (${courseTitle}) بنجاح! جميع المحاضرات والملازم متاحة لك الآن.`
    });

  } catch (fatalErr: any) {
    console.error('Fatal in redeem API:', fatalErr);
    return NextResponse.json({
      success: false,
      message: fatalErr?.message || 'حدث خطأ غير متوقع أثناء تفعيل الكود.'
    }, { status: 500 });
  }
}
