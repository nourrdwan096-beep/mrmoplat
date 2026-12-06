'use server';

import { supabaseAdmin } from '@/lib/supabaseServer';
import { getServerSession, requireStaffSession } from '@/lib/serverAuth';
import { checkAndConsumeRateLimit, isValidUuid, sanitizePlainText } from '@/lib/securityGuard';
import { secureUuid } from '@/lib/cryptoRandom';

const TEACHER_ID = 'a0000000-0000-4000-8000-000000000001';

export interface ServerStudentMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: 'teacher' | 'assistant' | 'super_admin';
  recipientStudentId?: string | null;
  recipientStudentName?: string | null;
  isBroadcast: boolean;
  title: string;
  content: string;
  isRead: boolean;
  whatsappReplyEnabled: boolean;
  createdAt: string;
  replyContent?: string;
  repliedAt?: string;
}

async function resolveProfileSenderUuid(sessionId: string): Promise<string | null> {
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
  return teacherRow?.id || null;
}

export async function fetchMessagesForStudentAction(requestedStudentId?: string): Promise<ServerStudentMessage[]> {
  try {
    const session = await getServerSession();
    if (!session) return [];

    const targetId =
      session.isStaff && requestedStudentId && isValidUuid(requestedStudentId)
        ? requestedStudentId
        : session.id;

    if (!isValidUuid(targetId)) return [];

    const rl = await checkAndConsumeRateLimit({
      scope: 'student_messages_read',
      identifier: session.id,
      maxAttempts: 60,
      windowMs: 5 * 60 * 1000,
    });
    if (!rl.allowed) return [];

    const { data, error } = await supabaseAdmin
      .from('student_messages')
      .select('*')
      .or(`is_broadcast.eq.true,recipient_student_id.eq.${targetId}`)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error || !data) return [];

    return data.map((d: any) => ({
      id: d.id,
      senderId: d.sender_id,
      senderName: 'مستر محمد رضوان',
      senderRole: 'teacher',
      recipientStudentId: d.recipient_student_id,
      isBroadcast: Boolean(d.is_broadcast),
      title: d.title || '',
      content: d.content || '',
      isRead: Boolean(d.is_read),
      whatsappReplyEnabled: d.whatsapp_reply_enabled ?? true,
      createdAt: d.created_at,
      replyContent: d.reply_content || undefined,
      repliedAt: d.replied_at || undefined,
    }));
  } catch (err) {
    console.error('fetchMessagesForStudentAction error:', err);
    return [];
  }
}

export async function fetchAllStaffMessagesAction(): Promise<ServerStudentMessage[]> {
  try {
    const staff = await requireStaffSession();
    if (!staff) return [];

    if (!staff.isTeacher && !staff.assistantMatrix?.canSendMessages && !staff.assistantMatrix?.canManageStudents) {
      return [];
    }

    const { data, error } = await supabaseAdmin
      .from('student_messages')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) return [];

    return data.map((d: any) => ({
      id: d.id,
      senderId: d.sender_id,
      senderName: 'مستر محمد رضوان',
      senderRole: 'teacher',
      recipientStudentId: d.recipient_student_id,
      recipientStudentName: d.recipient_student_name || null,
      isBroadcast: Boolean(d.is_broadcast),
      title: d.title || '',
      content: d.content || '',
      isRead: Boolean(d.is_read),
      whatsappReplyEnabled: d.whatsapp_reply_enabled ?? true,
      createdAt: d.created_at,
      replyContent: d.reply_content || undefined,
      repliedAt: d.replied_at || undefined,
    }));
  } catch (err) {
    console.error('fetchAllStaffMessagesAction error:', err);
    return [];
  }
}

export async function sendStudentMessageAction(payload: {
  recipientStudentId?: string | null;
  recipientStudentName?: string | null;
  isBroadcast: boolean;
  title: string;
  content: string;
}): Promise<{ success: boolean; message?: ServerStudentMessage; error?: string }> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { success: false, error: 'غير مصرح بإرسال الرسائل للطلاب' };
    }
    if (!staff.isTeacher && !staff.assistantMatrix?.canSendMessages) {
      return { success: false, error: 'لا تملك صلاحية إرسال رسائل أو إشعارات للطلاب' };
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'send_student_message',
      identifier: staff.id,
      maxAttempts: 40,
      windowMs: 10 * 60 * 1000,
    });
    if (!rl.allowed) {
      return { success: false, error: 'تم إرسال عدد كبير من الرسائل مؤخراً. يرجى الانتظار قليلاً.' };
    }

    const cleanTitle = sanitizePlainText(payload.title, 200);
    const cleanContent = sanitizePlainText(payload.content, 4000);
    if (!cleanTitle || !cleanContent) {
      return { success: false, error: 'عنوان الرسالة ومحتواها مطلوبان' };
    }

    const isBroadcast = Boolean(payload.isBroadcast);
    let recipientId: string | null = null;
    if (!isBroadcast) {
      if (!payload.recipientStudentId || !isValidUuid(payload.recipientStudentId)) {
        return { success: false, error: 'معرف الطالب المستهدف غير صالح' };
      }
      recipientId = payload.recipientStudentId;
    }

    const senderUuid = (await resolveProfileSenderUuid(staff.id)) || TEACHER_ID;
    const msgId = secureUuid();
    const nowIso = new Date().toISOString();

    const { error } = await supabaseAdmin.from('student_messages').insert([
      {
        id: msgId,
        sender_id: senderUuid,
        recipient_student_id: recipientId,
        is_broadcast: isBroadcast,
        title: cleanTitle,
        content: cleanContent,
        is_read: false,
        whatsapp_reply_enabled: true,
        created_at: nowIso,
      },
    ]);

    if (error) {
      console.error('sendStudentMessageAction insert error:', error);
      return { success: false, error: error.message };
    }

    try {
      const { dispatchPushSafely, sendPushToFilteredStudents, sendPushToUsers } = await import('@/lib/webPushServer');
      if (isBroadcast) {
        await dispatchPushSafely(
          sendPushToFilteredStudents(
            { stage: null, grade: null },
            {
              title: `📩 ${cleanTitle}`,
              body: cleanContent.slice(0, 160),
              url: '/student',
              tag: `student_msg_${msgId}`,
            }
          )
        );
      } else if (recipientId) {
        await dispatchPushSafely(
          sendPushToUsers([recipientId], {
            title: `📩 رسالة جديدة: ${cleanTitle}`,
            body: cleanContent.slice(0, 160),
            url: '/student',
            tag: `student_msg_${msgId}`,
          })
        );
      }
    } catch {}

    return {
      success: true,
      message: {
        id: msgId,
        senderId: senderUuid,
        senderName: staff.fullName || 'مستر محمد رضوان',
        senderRole: staff.isTeacher ? 'teacher' : 'assistant',
        recipientStudentId: recipientId,
        recipientStudentName: payload.recipientStudentName || null,
        isBroadcast,
        title: cleanTitle,
        content: cleanContent,
        isRead: false,
        whatsappReplyEnabled: true,
        createdAt: nowIso,
      },
    };
  } catch (err: any) {
    console.error('sendStudentMessageAction fatal error:', err);
    return { success: false, error: err?.message || 'تعذر إرسال الرسالة' };
  }
}

export async function markMessageAsReadAction(messageId: string): Promise<{ success: boolean }> {
  try {
    const session = await getServerSession();
    if (!session || !isValidUuid(messageId)) return { success: false };

    const { data: msg } = await supabaseAdmin
      .from('student_messages')
      .select('id, recipient_student_id, is_broadcast')
      .eq('id', messageId)
      .maybeSingle();

    if (!msg) return { success: false };
    if (!session.isStaff && !msg.is_broadcast && msg.recipient_student_id !== session.id) {
      return { success: false };
    }

    // Do not mutate shared global is_read on broadcasts for single student, only direct student messages
    if (!msg.is_broadcast && (msg.recipient_student_id === session.id || session.isStaff)) {
      await supabaseAdmin
        .from('student_messages')
        .update({ is_read: true })
        .eq('id', messageId);
    }
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function replyToMessageAction(
  messageId: string,
  replyText: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getServerSession();
    if (!session || !isValidUuid(messageId)) {
      return { success: false, error: 'بيانات الرسالة غير صالحة' };
    }

    const cleanReply = sanitizePlainText(replyText, 2000);
    if (!cleanReply) {
      return { success: false, error: 'نص الرد مطلوب' };
    }

    const { data: msg } = await supabaseAdmin
      .from('student_messages')
      .select('id, recipient_student_id')
      .eq('id', messageId)
      .maybeSingle();

    if (!msg || (!session.isStaff && msg.recipient_student_id !== session.id)) {
      return { success: false, error: 'غير مصرح بالرد على هذه الرسالة' };
    }

    const now = new Date().toISOString();
    await supabaseAdmin
      .from('student_messages')
      .update({ reply_content: cleanReply, replied_at: now })
      .eq('id', messageId);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'تعذر حفظ الرد' };
  }
}
