'use server';

import { supabaseAdmin } from '@/lib/supabaseServer';
import { getServerSession, requireStaffSession } from '@/lib/serverAuth';
import { sanitizePlainText } from '@/lib/securityGuard';

const isValidUUID = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

async function checkAnnouncementAuth() {
  const session = await requireStaffSession();
  if (!session) return false;
  if (session.isTeacher) return true;
  return Boolean(
    session.assistantMatrix?.canPublishAnnouncements ??
      session.assistantPermissions?.can_publish_announcements
  );
}

export async function fetchPublishedAnnouncementsServerAction(): Promise<any[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from('announcements')
      .select('id, title, content, image_url, target_stage, target_grade, is_published, created_at')
      .eq('is_published', true)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error || !data) return [];
    return data;
  } catch (err) {
    console.error('fetchPublishedAnnouncementsServerAction error:', err);
    return [];
  }
}

export async function fetchStaffAnnouncementsServerAction(): Promise<any[]> {
  try {
    const session = await getServerSession();
    const query = supabaseAdmin
      .from('announcements')
      .select('id, title, content, image_url, target_stage, target_grade, is_published, created_at')
      .order('created_at', { ascending: false })
      .limit(100);

    if (!session?.isStaff) {
      const { data, error } = await query.eq('is_published', true);
      if (error || !data) return [];
      return data;
    }

    const { data, error } = await query;
    if (error || !data) return [];
    return data;
  } catch (err) {
    console.error('fetchStaffAnnouncementsServerAction error:', err);
    return [];
  }
}

export async function deleteAnnouncementServerAction(id: string) {
  if (!(await checkAnnouncementAuth())) {
    return { success: false, error: 'غير مصرح لك بإدارة الإعلانات.' };
  }

  if (!isValidUUID(id)) {
    return { success: true };
  }

  try {
    const { error } = await supabaseAdmin
      .from('announcements')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('deleteAnnouncementServerAction error:', JSON.stringify(error));
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    console.error('deleteAnnouncementServerAction exception:', err?.message || err);
    return { success: false, error: err?.message || 'Failed to delete announcement' };
  }
}

export async function createAnnouncementServerAction(payload: {
  title: string;
  content: string;
  imageUrl?: string;
  targetStage?: 'middle' | 'high' | null;
  targetGrade?: 1 | 2 | 3 | null;
  isPublished?: boolean;
}) {
  if (!(await checkAnnouncementAuth())) {
    return { success: false, error: 'غير مصرح لك بنشر الإعلانات.' };
  }

  const cleanTitle = sanitizePlainText(payload.title, 220);
  const cleanContent = sanitizePlainText(payload.content, 5000);
  if (!cleanTitle || !cleanContent) {
    return { success: false, error: 'عنوان الإعلان ونصه مطلوبان.' };
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('announcements')
      .insert([
        {
          title: cleanTitle,
          content: cleanContent,
          image_url: payload.imageUrl || null,
          target_stage: payload.targetStage === 'middle' || payload.targetStage === 'high' ? payload.targetStage : null,
          target_grade: payload.targetGrade && [1, 2, 3].includes(Number(payload.targetGrade)) ? Number(payload.targetGrade) : null,
          is_published: payload.isPublished ?? true,
        },
      ])
      .select()
      .single();

    if (error) {
      console.error('createAnnouncementServerAction error:', error);
      return { success: false, error: error.message };
    }

    if ((payload.isPublished ?? true) === true) {
      try {
        const { dispatchPushSafely, sendPushToFilteredStudents } = await import('@/lib/webPushServer');
        await dispatchPushSafely(
          sendPushToFilteredStudents(
            { stage: payload.targetStage || null, grade: payload.targetGrade || null },
            {
              title: `📢 ${cleanTitle || 'إعلان جديد في المنصة'}`,
              body: cleanContent.slice(0, 160) || 'إعلان جديد من مستر محمد رضوان.',
              url: '/student',
              tag: `announcement_${data?.id || Date.now()}`,
            }
          )
        );
      } catch {}
    }

    return { success: true, data };
  } catch (err: any) {
    console.error('createAnnouncementServerAction exception:', err);
    return { success: false, error: err?.message || 'Failed to create announcement' };
  }
}

export async function updateAnnouncementServerAction(
  id: string,
  payload: {
    title: string;
    content: string;
    imageUrl?: string;
    targetStage?: 'middle' | 'high' | null;
    targetGrade?: 1 | 2 | 3 | null;
    isPublished?: boolean;
  }
) {
  if (!(await checkAnnouncementAuth())) {
    return { success: false, error: 'غير مصرح لك بتعديل الإعلانات.' };
  }

  if (!isValidUUID(id)) {
    return { success: false, error: 'معرف الإعلان غير صالح.' };
  }

  const cleanTitle = sanitizePlainText(payload.title, 220);
  const cleanContent = sanitizePlainText(payload.content, 5000);
  if (!cleanTitle || !cleanContent) {
    return { success: false, error: 'عنوان الإعلان ونصه مطلوبان.' };
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('announcements')
      .update({
        title: cleanTitle,
        content: cleanContent,
        image_url: payload.imageUrl || null,
        target_stage: payload.targetStage === 'middle' || payload.targetStage === 'high' ? payload.targetStage : null,
        target_grade: payload.targetGrade && [1, 2, 3].includes(Number(payload.targetGrade)) ? Number(payload.targetGrade) : null,
        is_published: payload.isPublished ?? true,
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('updateAnnouncementServerAction error:', JSON.stringify(error));
      return { success: false, error: error.message };
    }

    return { success: true, data };
  } catch (err: any) {
    console.error('updateAnnouncementServerAction exception:', err?.message || err);
    return { success: false, error: err?.message || 'Failed to update announcement' };
  }
}
