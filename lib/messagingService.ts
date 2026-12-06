import {
  fetchMessagesForStudentAction,
  fetchAllStaffMessagesAction,
  sendStudentMessageAction,
  markMessageAsReadAction,
  replyToMessageAction,
} from '@/app/actions/messagingActions';

export interface StudentMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: 'teacher' | 'assistant' | 'super_admin';
  recipientStudentId?: string | null; // null if broadcast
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

/**
 * Fetch messages for a specific student (broadcasts + personal messages sent to them)
 */
export async function fetchMessagesForStudent(studentId: string): Promise<StudentMessage[]> {
  try {
    return await fetchMessagesForStudentAction(studentId);
  } catch (err) {
    console.error('Error in fetchMessagesForStudent:', err);
    return [];
  }
}

/**
 * Fetch all messages sent by the teacher (for Teacher Dashboard)
 */
export async function fetchAllTeacherMessages(): Promise<StudentMessage[]> {
  try {
    return await fetchAllStaffMessagesAction();
  } catch (err) {
    console.error('Error in fetchAllTeacherMessages:', err);
    return [];
  }
}

/**
 * Send a message (broadcast or personal) via authorized Server Action
 */
export async function sendMessage(payload: {
  senderId: string;
  senderName: string;
  senderRole: 'teacher' | 'assistant' | 'super_admin';
  recipientStudentId?: string | null;
  recipientStudentName?: string | null;
  isBroadcast: boolean;
  title: string;
  content: string;
}): Promise<StudentMessage> {
  const res = await sendStudentMessageAction({
    recipientStudentId: payload.recipientStudentId || null,
    recipientStudentName: payload.recipientStudentName || null,
    isBroadcast: payload.isBroadcast,
    title: payload.title,
    content: payload.content,
  });

  if (!res.success || !res.message) {
    throw new Error(res.error || 'تعذر إرسال الرسالة');
  }

  return res.message;
}

export const saveTeacherMessage = sendMessage;

/**
 * Mark a message as read
 */
export async function markMessageAsRead(messageId: string): Promise<void> {
  try {
    await markMessageAsReadAction(messageId);
  } catch (e) {
    console.error(e);
  }
}

/**
 * Student replies to a message
 */
export async function replyToMessage(
  messageId: string,
  replyText: string
): Promise<void> {
  const res = await replyToMessageAction(messageId, replyText);
  if (!res.success) {
    throw new Error(res.error || 'تعذر حفظ الرد');
  }
}
