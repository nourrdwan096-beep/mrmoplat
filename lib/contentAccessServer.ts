import 'server-only';

import { supabaseAdmin } from '@/lib/supabaseServer';
import type { VerifiedServerSession } from '@/lib/serverAuth';

export function parseCourseMetaRow(row: any): any {
  let description = row?.description || '';
  let originalPrice = undefined;
  let hasDiscount = false;
  let enforceUnitProgression = true;
  let enforceItemProgression = true;
  let maxDevices = typeof row?.max_devices === 'number' && row.max_devices > 0 ? row.max_devices : 3;

  const metaMatch = description.match(/\n\n<!--meta:([\s\S]*?)-->$/);
  if (metaMatch) {
    try {
      const parsed = JSON.parse(metaMatch[1]);
      if (parsed.originalPrice !== undefined) originalPrice = parsed.originalPrice;
      if (parsed.hasDiscount !== undefined) hasDiscount = parsed.hasDiscount;
      if (parsed.enforceUnitProgression !== undefined) enforceUnitProgression = parsed.enforceUnitProgression;
      if (parsed.enforceItemProgression !== undefined) enforceItemProgression = parsed.enforceItemProgression;
      if (parsed.maxDevices !== undefined) {
        const parsedMax = Number(parsed.maxDevices);
        if (!Number.isNaN(parsedMax) && parsedMax >= 1) {
          maxDevices = Math.floor(parsedMax);
        }
      }
      description = description.replace(metaMatch[0], '');
    } catch {
      // ignore invalid meta JSON
    }
  }

  return {
    id: row?.id || '',
    title: row?.title || '',
    description,
    originalPrice,
    hasDiscount,
    enforceUnitProgression,
    enforceItemProgression,
    maxDevices,
    isFree: Boolean(row?.is_free) || Number(row?.price) === 0,
    isPublished: row?.is_published !== false,
    publishDate: row?.publish_date || undefined,
    expiryDate: row?.expiry_date || undefined,
  };
}

export async function hasCourseContentAccessServer(
  session: VerifiedServerSession | null,
  courseId?: string | null
): Promise<boolean> {
  if (!session) return false;
  if (session.isStaff) return true;
  if (session.role !== 'student' || session.status !== 'active' || !courseId) return false;

  const { data: enrollment } = await supabaseAdmin
    .from('course_enrollments')
    .select('id')
    .eq('student_id', session.id)
    .eq('course_id', courseId)
    .eq('is_active', true)
    .maybeSingle();

  if (enrollment?.id) return true;

  const { data: course } = await supabaseAdmin
    .from('courses')
    .select('is_free, price, is_published')
    .eq('id', courseId)
    .maybeSingle();

  if (!course || course.is_published === false) return false;
  return Boolean(course.is_free === true || Number(course.price) === 0);
}

export async function checkStudentDocumentAccessServer(
  studentId: string,
  itemRow: any
): Promise<{ isAccessible: boolean; reason?: string }> {
  if (!itemRow || !itemRow.course_id) {
    return { isAccessible: false, reason: 'المحتوى المطلوب غير موجود.' };
  }

  const today = new Date().toISOString().split('T')[0];

  const { data: courseRow } = await supabaseAdmin
    .from('courses')
    .select('*')
    .eq('id', itemRow.course_id)
    .maybeSingle();

  if (!courseRow || courseRow.is_published === false) {
    return { isAccessible: false, reason: 'هذا الكورس غير متاح أو مغلق حالياً.' };
  }
  if (courseRow.publish_date && today < String(courseRow.publish_date)) {
    return { isAccessible: false, reason: `هذا الكورس مجدول للبدء بتاريخ ${courseRow.publish_date}.` };
  }
  if (courseRow.expiry_date && today > String(courseRow.expiry_date)) {
    return { isAccessible: false, reason: `انتهت صلاحية هذا الكورس بتاريخ ${courseRow.expiry_date}.` };
  }

  if (itemRow.start_date && today < String(itemRow.start_date)) {
    return { isAccessible: false, reason: `هذا العنصر مجدول ومحدد للبدء بتاريخ ${itemRow.start_date}.` };
  }
  if (itemRow.end_date && today > String(itemRow.end_date)) {
    return { isAccessible: false, reason: `انتهى الموعد النهائي لهذا العنصر بتاريخ ${itemRow.end_date}.` };
  }

  const parsedCourse = parseCourseMetaRow(courseRow);
  const enforceUnitProgression = parsedCourse.enforceUnitProgression ?? true;
  const enforceItemProgression = parsedCourse.enforceItemProgression ?? true;

  if (!enforceUnitProgression && !enforceItemProgression) {
    return { isAccessible: true };
  }

  const [{ data: units }, { data: allItems }, { data: progRows }] = await Promise.all([
    supabaseAdmin
      .from('course_units')
      .select('id, order_index, unit_number, title')
      .eq('course_id', itemRow.course_id)
      .order('order_index', { ascending: true }),
    supabaseAdmin
      .from('unit_items')
      .select('id, unit_id, item_type, order_index, is_prerequisite_required')
      .eq('course_id', itemRow.course_id)
      .order('order_index', { ascending: true }),
    supabaseAdmin
      .from('student_item_progress')
      .select('item_id, is_passed')
      .eq('student_id', studentId)
      .eq('course_id', itemRow.course_id),
  ]);

  const passedSet = new Set(
    (progRows || []).filter((p: any) => p.is_passed === true).map((p: any) => p.item_id)
  );
  const sortedUnits = (units || []).slice().sort(
    (a: any, b: any) => (a.order_index || 0) - (b.order_index || 0) || (a.unit_number || 0) - (b.unit_number || 0)
  );
  const currentUnitIdx = sortedUnits.findIndex((u: any) => u.id === itemRow.unit_id);

  const itemsByUnit = new Map<string, any[]>();
  (allItems || []).forEach((it: any) => {
    const arr = itemsByUnit.get(it.unit_id) || [];
    arr.push(it);
    itemsByUnit.set(it.unit_id, arr);
  });

  if (enforceUnitProgression && currentUnitIdx > 0) {
    for (let uIdx = 0; uIdx < currentUnitIdx; uIdx++) {
      const prevUnit = sortedUnits[uIdx];
      const prevItems = itemsByUnit.get(prevUnit.id) || [];
      for (const pItem of prevItems) {
        const isCore = pItem.item_type === 'video' || pItem.item_type === 'homework' || pItem.item_type === 'exam';
        if (isCore && pItem.is_prerequisite_required !== false && !passedSet.has(pItem.id)) {
          return {
            isAccessible: false,
            reason: `يجب إكمال واجتياز (${prevUnit.title}) أولاً لفتح هذا المحتوى.`,
          };
        }
      }
    }
  }

  if (enforceItemProgression && itemRow.is_prerequisite_required !== false && itemRow.unit_id) {
    const currentUnitItems = (itemsByUnit.get(itemRow.unit_id) || []).slice().sort(
      (a: any, b: any) => (a.order_index || 0) - (b.order_index || 0)
    );
    const currentItemIdx = currentUnitItems.findIndex((i: any) => i.id === itemRow.id);
    if (currentItemIdx > 0) {
      for (let iIdx = 0; iIdx < currentItemIdx; iIdx++) {
        const prevItem = currentUnitItems[iIdx];
        const isCore = prevItem.item_type === 'video' || prevItem.item_type === 'homework' || prevItem.item_type === 'exam';
        if (isCore && prevItem.is_prerequisite_required !== false && !passedSet.has(prevItem.id)) {
          return {
            isAccessible: false,
            reason: 'يجب اجتياز الدروس والاختبارات السابقة أولاً قبل فتح هذا الملف.',
          };
        }
      }
    }
  }

  return { isAccessible: true };
}

export function isSafeDocumentTargetUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('/') ||
    lower.startsWith('data:application/pdf') ||
    lower.startsWith('data:image/')
  ) {
    return true;
  }
  return false;
}
