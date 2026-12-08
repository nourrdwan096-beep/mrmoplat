'use server';

import { supabaseAdmin } from '@/lib/supabaseServer';
import { requireTeacherSession } from '@/lib/serverAuth';
import { isValidUuid, sanitizePlainText } from '@/lib/securityGuard';
import { secureUuid } from '@/lib/cryptoRandom';

const TEACHER_ID = 'a0000000-0000-4000-8000-000000000001';

export interface ServerTeacherNote {
  id: string;
  title: string;
  content?: string;
  itemType: 'schedule' | 'note' | 'lecture';
  scheduledDatetime?: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  isCompleted: boolean;
  targetStage?: 'middle' | 'high' | null;
  targetGrade?: 1 | 2 | 3 | null;
  createdAt: string;
}

async function resolveTeacherProfileUuid(sessionId: string): Promise<string> {
  if (isValidUuid(sessionId)) {
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('id', sessionId)
      .maybeSingle();
    if (data?.id) return data.id;
  }
  const { data: teacherRow } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .in('role', ['teacher', 'super_admin'])
    .limit(1)
    .maybeSingle();
  return teacherRow?.id || TEACHER_ID;
}

export async function fetchTeacherNotesAction(): Promise<ServerTeacherNote[]> {
  try {
    const teacher = await requireTeacherSession();
    if (!teacher) return [];

    const { data, error } = await supabaseAdmin
      .from('teacher_schedules_and_notes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data) return [];

    return data.map((d: any) => ({
      id: d.id,
      title: d.title,
      content: d.content || undefined,
      itemType: (d.item_type || 'note') as 'schedule' | 'note' | 'lecture',
      scheduledDatetime: d.scheduled_datetime || undefined,
      priority: (d.priority || 'normal') as 'low' | 'normal' | 'high' | 'urgent',
      isCompleted: Boolean(d.is_completed),
      targetStage: d.target_stage || null,
      targetGrade: d.target_grade || null,
      createdAt: d.created_at,
    }));
  } catch (err) {
    console.error('fetchTeacherNotesAction error:', err);
    return [];
  }
}

export async function createTeacherNoteAction(payload: {
  id?: string;
  title: string;
  content?: string;
  itemType: 'schedule' | 'note' | 'lecture';
  scheduledDatetime?: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
}): Promise<{ success: boolean; note?: ServerTeacherNote; error?: string }> {
  try {
    const teacher = await requireTeacherSession();
    if (!teacher) {
      return { success: false, error: 'ملاحظات وجدول المعلم متاحة للمعلم فقط' };
    }

    const cleanTitle = sanitizePlainText(payload.title, 200);
    if (!cleanTitle) {
      return { success: false, error: 'عنوان الملاحظة مطلوب' };
    }

    const noteId = payload.id && isValidUuid(payload.id) ? payload.id : secureUuid();
    const teacherUuid = await resolveTeacherProfileUuid(teacher.id);
    const nowIso = new Date().toISOString();

    const cleanContent = sanitizePlainText(payload.content || '', 4000);
    const safeItemType = ['schedule', 'note', 'lecture'].includes(payload.itemType) ? payload.itemType : 'note';
    const safePriority = ['low', 'normal', 'high', 'urgent'].includes(payload.priority) ? payload.priority : 'normal';
    const safeScheduled = typeof payload.scheduledDatetime === 'string' ? payload.scheduledDatetime.trim().slice(0, 64) : undefined;

    const { error } = await supabaseAdmin.from('teacher_schedules_and_notes').insert([
      {
        id: noteId,
        teacher_id: teacherUuid,
        title: cleanTitle,
        content: cleanContent || null,
        item_type: safeItemType,
        scheduled_datetime: safeScheduled || null,
        priority: safePriority,
        is_completed: false,
        created_at: nowIso,
      },
    ]);

    if (error) {
      return { success: false, error: error.message };
    }

    return {
      success: true,
      note: {
        id: noteId,
        title: cleanTitle,
        content: cleanContent || undefined,
        itemType: safeItemType as 'schedule' | 'note' | 'lecture',
        scheduledDatetime: safeScheduled,
        priority: safePriority as 'low' | 'normal' | 'high' | 'urgent',
        isCompleted: false,
        createdAt: nowIso,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'تعذر حفظ الملاحظة' };
  }
}

export async function updateTeacherNoteAction(
  id: string,
  payload: {
    title: string;
    content?: string;
    itemType: 'schedule' | 'note' | 'lecture';
    scheduledDatetime?: string;
    priority: 'low' | 'normal' | 'high' | 'urgent';
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const teacher = await requireTeacherSession();
    if (!teacher) return { success: false, error: 'غير مصرح' };
    if (!isValidUuid(id)) return { success: false, error: 'معرف الملاحظة غير صالح' };

    const cleanTitle = sanitizePlainText(payload.title, 200);
    if (!cleanTitle) return { success: false, error: 'العنوان مطلوب' };

    const { error } = await supabaseAdmin
      .from('teacher_schedules_and_notes')
      .update({
        title: cleanTitle,
        content: sanitizePlainText(payload.content || '', 4000) || null,
        item_type: ['schedule', 'note', 'lecture'].includes(payload.itemType) ? payload.itemType : 'note',
        scheduled_datetime: payload.scheduledDatetime || null,
        priority: ['low', 'normal', 'high', 'urgent'].includes(payload.priority) ? payload.priority : 'normal',
      })
      .eq('id', id);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

export async function toggleTeacherNoteCompleteAction(
  id: string,
  isCompleted: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const teacher = await requireTeacherSession();
    if (!teacher) return { success: false, error: 'غير مصرح' };
    if (!isValidUuid(id)) return { success: false, error: 'معرف الملاحظة غير صالح' };

    const { error } = await supabaseAdmin
      .from('teacher_schedules_and_notes')
      .update({ is_completed: Boolean(isCompleted) })
      .eq('id', id);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

export async function fetchAuditLogsServerAction(limit = 50): Promise<any[]> {
  try {
    const teacher = await requireTeacherSession();
    if (!teacher) return [];

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 150);
    const { data, error } = await supabaseAdmin
      .from('audit_logs')
      .select('id, actor_id, actor_name, actor_role, action_type, target_entity, target_id, details, created_at')
      .neq('target_entity', 'web_push_vapid_config')
      .neq('target_entity', 'security_rate_limit')
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (error || !data) return [];

    return data.map((d: any) => ({
      id: d.id,
      actorId: d.actor_id,
      actorName: d.actor_name,
      actorRole: d.actor_role,
      actionType: d.action_type,
      targetEntity: d.target_entity,
      targetId: d.target_id,
      details: d.details,
      createdAt: d.created_at,
    }));
  } catch (err) {
    console.error('fetchAuditLogsServerAction error:', err);
    return [];
  }
}
