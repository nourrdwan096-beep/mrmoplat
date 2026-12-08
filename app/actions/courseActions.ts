'use server';

import { supabaseAdmin } from '@/lib/supabaseServer';
import { revalidatePath } from 'next/cache';
import {
  getServerSession,
  requireStaffSession,
  canAssistantAccessCoursePerm,
  canAssistantAccessAnyCoursePerm,
} from '@/lib/serverAuth';
import { canAccessCourse, getItemTypePermissionKey } from '@/lib/assistantPermissions';
import { secureRandomString } from '@/lib/cryptoRandom';
import { signDocumentAccessToken } from '@/lib/sessionCrypto';
import { getRequestRiskSignals, isSafeHttpOrRelativeUrl, isValidUuid, pickAllowedFields } from '@/lib/securityGuard';

async function maskProtectedDocumentUrl(
  rawUrl: string | null | undefined,
  itemId: string,
  courseId: string,
  userId?: string | null
): Promise<string> {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('idb://')) return rawUrl;
  if (!userId || !isValidUuid(itemId) || !isValidUuid(courseId)) return '';
  try {
    const { uaHash } = await getRequestRiskSignals().catch(() => ({ uaHash: undefined }));
    const token = await signDocumentAccessToken({ itemId, courseId, userId, uaHash });
    return `/api/documents/access?token=${encodeURIComponent(token)}`;
  } catch {
    return '';
  }
}

export async function getTeacherCourses() {
  const session = await requireStaffSession();
  if (!session) {
    throw new Error('غير مصرح بالوصول لبيانات الكورسات الإدارية');
  }

  const { data, error } = await supabaseAdmin
    .from('courses')
    .select(`
      *,
      units:course_units(count),
      enrollments:course_enrollments(count)
    `)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  if (!session.isTeacher && session.assistantMatrix) {
    return (data || []).filter((c: any) => canAccessCourse(session.assistantMatrix!, c.id));
  }
  return data;
}

export async function getCourseDetails(courseId: string) {
  if (!isValidUuid(courseId)) {
    throw new Error('معرف الكورس غير صالح');
  }
  const session = await getServerSession();
  const { data: course, error } = await supabaseAdmin
    .from('courses')
    .select('*')
    .eq('id', courseId)
    .single();

  if (error || !course) throw new Error(error?.message || 'الكورس غير موجود');

  if (!session?.isStaff && course.is_published === false) {
    throw new Error('هذا الكورس غير متاح حالياً');
  }

  let canViewMedia = false;
  if (session?.isStaff) {
    canViewMedia = true;
  } else if (session?.role === 'student' && session.status === 'active') {
    const isFree = course.is_free === true || Number(course.price) === 0;
    if (isFree) {
      canViewMedia = true;
    } else {
      const { data: enr } = await supabaseAdmin
        .from('course_enrollments')
        .select('id')
        .eq('student_id', session.id)
        .eq('course_id', courseId)
        .eq('is_active', true)
        .maybeSingle();
      canViewMedia = Boolean(enr?.id);
    }
  }

  const { data: units, error: unitsError } = await supabaseAdmin
    .from('course_units')
    .select(`
      *,
      items:unit_items(*)
    `)
    .eq('course_id', courseId)
    .order('order_index', { ascending: true });

  if (unitsError) throw new Error(unitsError.message);

  const canExposeRawVideoSource = Boolean(
    session?.isTeacher ||
    (session?.isStaff && canAssistantAccessAnyCoursePerm(session, courseId, ['canAddVideos', 'canEditCourseSettings', 'canTransferContent']))
  );

  // Sort items inside units and strip protected media links & video URLs cleanly
  const formattedUnits = await Promise.all(
    (units || []).map(async (u) => ({
      ...u,
      items: (
        await Promise.all(
          (u.items || []).map(async (it: any) => {
            let pdfUrl = '';
            if (canViewMedia && it.pdf_attachment_url) {
              pdfUrl = session?.isStaff
                ? it.pdf_attachment_url
                : await maskProtectedDocumentUrl(it.pdf_attachment_url, it.id, it.course_id, session?.id);
            }
            return {
              ...it,
              obfuscated_video_id: canExposeRawVideoSource ? (it.obfuscated_video_id || '') : '',
              direct_video_url: canExposeRawVideoSource ? (it.direct_video_url || '') : '',
              pdf_attachment_url: pdfUrl,
            };
          })
        )
      ).sort((a: any, b: any) => a.order_index - b.order_index),
    }))
  );

  return { course, units: formattedUnits };
}

export async function createCourse(courseData: any) {
  const session = await requireStaffSession();
  if (!session || !session.isTeacher) throw new Error('غير مصرح بإنشاء الكورسات — صلاحية حصرية للمعلم');
  const safeCourse = pickAllowedFields(courseData, [
    'id',
    'title',
    'description',
    'thumbnail_url',
    'stage',
    'grade',
    'education_type',
    'price',
    'is_free',
    'is_published',
    'publish_date',
    'expiry_date',
    'teacher_id',
  ]) as Record<string, unknown>;
  if (
    safeCourse.thumbnail_url &&
    !isSafeHttpOrRelativeUrl(safeCourse.thumbnail_url, { allowRelative: true, allowHttp: true, allowDataImage: true })
  ) {
    delete safeCourse.thumbnail_url;
  }
  const { data, error } = await supabaseAdmin
    .from('courses')
    .insert([safeCourse])
    .select()
    .single();

  if (error) throw new Error(error.message);
  revalidatePath('/teacher');
  return data;
}

export async function createCourseUnit(unitData: any) {
  const session = await requireStaffSession();
  if (!session) throw new Error('غير مصرح بإنشاء الوحدات');
  if (!isValidUuid(unitData?.course_id)) {
    throw new Error('معرف الكورس غير صالح');
  }
  if (!session.isTeacher && !canAssistantAccessCoursePerm(session, unitData.course_id, 'canManageUnits')) {
    throw new Error('غير مصرح للمساعد بإضافة وحدات لهذا الكورس');
  }
  const safeUnit = pickAllowedFields(unitData, [
    'id',
    'course_id',
    'unit_number',
    'title',
    'description',
    'order_index',
    'is_published',
  ]);
  const { data, error } = await supabaseAdmin
    .from('course_units')
    .insert([safeUnit])
    .select()
    .single();

  if (error) throw new Error(error.message);
  revalidatePath('/teacher');
  return data;
}

export async function createUnitItem(itemData: any) {
  const session = await requireStaffSession();
  if (!session) throw new Error('غير مصرح بإنشاء الدروس');
  if (!isValidUuid(itemData?.course_id) || !isValidUuid(itemData?.unit_id)) {
    throw new Error('معرف الكورس أو الوحدة غير صالح');
  }
  if (!session.isTeacher) {
    const permKey = getItemTypePermissionKey(itemData?.item_type);
    if (!permKey || !canAssistantAccessCoursePerm(session, itemData.course_id, permKey)) {
      throw new Error('غير مصرح للمساعد بإضافة هذا النوع من المحتوى');
    }
  }
  const safeItem = pickAllowedFields(itemData, [
    'id',
    'unit_id',
    'course_id',
    'item_type',
    'title',
    'description',
    'order_index',
    'is_prerequisite_required',
    'passing_score_percentage',
    'video_source_type',
    'obfuscated_video_id',
    'direct_video_url',
    'pdf_attachment_url',
    'duration_minutes',
    'total_marks',
    'max_exam_attempts',
    'start_date',
    'end_date',
  ]) as Record<string, unknown>;
  if (
    safeItem.direct_video_url &&
    !isSafeHttpOrRelativeUrl(safeItem.direct_video_url, { allowRelative: true, allowHttp: true })
  ) {
    throw new Error('رابط الفيديو غير آمن أو غير صالح.');
  }
  if (
    safeItem.pdf_attachment_url &&
    !String(safeItem.pdf_attachment_url).startsWith('idb://') &&
    !String(safeItem.pdf_attachment_url).startsWith('data:application/pdf;base64,') &&
    !isSafeHttpOrRelativeUrl(safeItem.pdf_attachment_url, { allowRelative: true, allowHttp: true, allowDataImage: true })
  ) {
    throw new Error('رابط المرفق غير آمن أو غير صالح.');
  }
  const { data, error } = await supabaseAdmin
    .from('unit_items')
    .insert([safeItem])
    .select()
    .single();

  if (error) throw new Error(error.message);

  if (data?.id && data?.course_id) {
    try {
      const { dispatchPushSafely, sendPushToEnrolledStudents } = await import('@/lib/webPushServer');
      const type = data.item_type;
      const title =
        type === 'video'
          ? 'فيديو وشرح جديد متاح 🎬'
          : type === 'exam'
          ? 'امتحان جديد متاح للحل 📝'
          : type === 'homework'
          ? 'واجب جديد مطلوب حله 📚'
          : 'ملزمة ومذكرة جديدة متاحة 📄';
      const url =
        type === 'video'
          ? `/watch/${data.course_id}/${data.id}`
          : `/student/study/${data.course_id}?itemId=${data.id}`;

      await dispatchPushSafely(
        sendPushToEnrolledStudents(data.course_id, {
          title,
          body: `تمت إضافة "${data.title || 'محتوى جديد'}" إلى الكورس.`,
          url,
          tag: `unit_item_${data.id}`,
        })
      );
    } catch {}
  }

  revalidatePath('/teacher');
  return data;
}

export async function generateActivationCodes(
  courseId: string, 
  count: number, 
  batchName: string, 
  createdBy?: string,
  options?: {
    studentBirthDate?: string;
    assignedStudentName?: string;
    centerOrGroup?: string;
  }
) {
  const session = await requireStaffSession();
  if (!session) throw new Error('غير مصرح بإصدار أكواد التفعيل');
  if (!isValidUuid(courseId)) throw new Error('معرف الكورس غير صالح');
  if (!session.isTeacher && !canAssistantAccessCoursePerm(session, courseId, 'canGenerateCodes')) {
    throw new Error('غير مصرح للمساعد بإصدار أكواد تفعيل لهذا الكورس');
  }
  const safeCount = Math.min(500, Math.max(1, Math.floor(Number(count) || 1)));
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

  // Format date tag: birth date if provided, otherwise current issue date
  let dateTag = '';
  const resolvedDob = options?.studentBirthDate?.trim();
  if (resolvedDob) {
    const parts = resolvedDob.split(/[-/]/);
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        dateTag = `${parts[0].slice(2)}${parts[1].padStart(2, '0')}${parts[2].padStart(2, '0')}`;
      } else if (parts[2].length === 4) {
        dateTag = `${parts[2].slice(2)}${parts[1].padStart(2, '0')}${parts[0].padStart(2, '0')}`;
      }
    }
    if (!dateTag) {
      const digits = resolvedDob.replace(/\D/g, '');
      dateTag = digits.slice(-6).padStart(6, '0');
    }
  }

  if (!dateTag) {
    const now = new Date();
    const y = String(now.getFullYear()).slice(2);
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    dateTag = `${y}${m}${d}`;
  }

  const codesToInsert = Array.from({ length: safeCount }).map(() => {
    const part1 = secureRandomString(4, chars);
    const part2 = secureRandomString(4, chars);
    const code = `MR-${dateTag}-${part1}-${part2}`;

    let fullBatchDisplay = batchName?.trim() || 'دفعة ' + new Date().toLocaleDateString('ar-EG');
    if (options?.centerOrGroup?.trim()) {
      fullBatchDisplay += ` [سنتر: ${options.centerOrGroup.trim()}]`;
    }
    if (options?.assignedStudentName?.trim()) {
      fullBatchDisplay += ` [مخصص: ${options.assignedStudentName.trim()}]`;
    }
    if (resolvedDob) {
      fullBatchDisplay += ` [ميلاد: ${resolvedDob}]`;
    }

    return {
      course_id: courseId,
      code,
      batch_name: fullBatchDisplay,
      created_by: createdBy && isValidUuid(createdBy) ? createdBy : (isValidUuid(session.id) ? session.id : null)
    };
  });

  const { data, error } = await supabaseAdmin
    .from('course_activation_codes')
    .insert(codesToInsert)
    .select();

  if (error) throw new Error(error.message);
  revalidatePath('/teacher');
  return data;
}

export async function getCourseCodes(courseId: string) {
  const session = await requireStaffSession();
  if (!session) throw new Error('غير مصرح بعرض أكواد التفعيل');
  if (!isValidUuid(courseId)) throw new Error('معرف الكورس غير صالح');
  if (!session.isTeacher && !canAssistantAccessAnyCoursePerm(session, courseId, ['canGenerateCodes', 'canViewCourseStudents'])) {
    throw new Error('غير مصرح للمساعد بعرض أكواد هذا الكورس');
  }
  const { data, error } = await supabaseAdmin
    .from('course_activation_codes')
    .select('*, used_by:profiles(full_name)')
    .eq('course_id', courseId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return data;
}
