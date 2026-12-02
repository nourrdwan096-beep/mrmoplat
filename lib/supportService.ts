import { fetchAssistants } from './teacherService';
import { cachedFetch, getCachedValue, invalidateCache } from './clientCache';
import {
  buildTicketCourseContext,
  parseSupportAttachments,
  serializeSupportAttachments,
} from './supportAttachments';

export interface TicketSender {
  id: string;
  full_name: string;
  role: string;
}

export interface TicketMessage {
  id: string;
  ticket_id: string;
  ticketId?: string;
  sender_id: string;
  senderId?: string;
  sender_role: 'student' | 'teacher' | 'assistant' | 'super_admin';
  senderRole?: 'student' | 'teacher' | 'assistant' | 'super_admin';
  message: string;
  attachment_url?: string | null;
  attachmentUrl?: string | null;
  attachments?: string[];
  created_at: string;
  createdAt?: string;
  sender?: TicketSender | null;
  senderName?: string;
}

export interface SupportTicket {
  id: string;
  ticket_number: number;
  ticketNumber?: number;
  student_id: string;
  studentId?: string;
  student_name?: string;
  studentName?: string;
  student_phone?: string;
  studentPhone?: string;
  studentStage?: string;
  studentGrade?: number;
  studentEducationType?: string;
  studentEducationSummary?: string;
  course_id?: string | null;
  courseId?: string | null;
  course_title?: string | null;
  courseTitle?: string | null;
  courseContextLabel?: string;
  enrolledCourses?: Array<{ id: string; title: string }>;
  isEnrolledInAnyCourse?: boolean;
  ticket_type: 'technical' | 'academic';
  ticketType?: 'technical' | 'academic';
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  assigned_to_assistant_id?: string | null;
  assignedToAssistantId?: string | null;
  assigned_assistant_name?: string | null;
  assignedAssistantName?: string | null;
  lastSenderRole?: string;
  messagesCount?: number;
  hasAttachments?: boolean;
  created_at: string;
  createdAt?: string;
  updated_at: string;
  updatedAt?: string;
  course?: { id: string; title: string } | null;
  student?: {
    id: string;
    full_name: string;
    fullName?: string;
    phone?: string;
    stage?: string;
    grade?: number;
    education_type?: string;
    educationType?: string;
  } | null;
  assigned_assistant?: { id: string; full_name: string; fullName?: string } | null;
  messages?: TicketMessage[];
}

const LOCAL_TICKETS_KEY = 'mr_radwan_support_tickets_cache';
const LOCAL_MESSAGES_KEY = 'mr_radwan_ticket_messages_cache';

function getLocalTickets(): SupportTicket[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_TICKETS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalTickets(tickets: SupportTicket[]) {
  if (typeof window === 'undefined') return;
  try {
    // Strip heavy base64 data URLs from localStorage cache so quota is never exceeded
    const light = tickets.slice(0, 40).map((t) => ({
      ...t,
      messages: (t.messages || []).slice(-10).map((m) => ({
        ...m,
        attachment_url: null,
        attachmentUrl: null,
        attachments: undefined,
      })),
    }));
    localStorage.setItem(LOCAL_TICKETS_KEY, JSON.stringify(light));
    window.dispatchEvent(new CustomEvent('mr_radwan_support_updated'));
    window.dispatchEvent(new CustomEvent('mr_radwan_notifications_updated'));
  } catch (e) {
    console.warn('saveLocalTickets error:', e);
  }
}

function getLocalMessages(): TicketMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_MESSAGES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalMessages(msgs: TicketMessage[]) {
  if (typeof window === 'undefined') return;
  try {
    const light = msgs.slice(-80).map((m) => ({
      ...m,
      attachment_url: null,
      attachmentUrl: null,
      attachments: undefined,
    }));
    localStorage.setItem(LOCAL_MESSAGES_KEY, JSON.stringify(light));
    window.dispatchEvent(new CustomEvent('mr_radwan_support_updated'));
    window.dispatchEvent(new CustomEvent('mr_radwan_notifications_updated'));
  } catch (e) {
    console.warn('saveLocalMessages error:', e);
  }
}

function hydrateTicket(ticket: SupportTicket): SupportTicket {
  const messages = (ticket.messages || []).map((m) => ({
    ...m,
    attachments: m.attachments || parseSupportAttachments(m.attachmentUrl || m.attachment_url),
  }));
  const ctx =
    ticket.courseContextLabel
      ? {
          enrolledCourses: ticket.enrolledCourses || [],
          isEnrolledInAnyCourse: Boolean(ticket.isEnrolledInAnyCourse),
          courseContextLabel: ticket.courseContextLabel,
        }
      : buildTicketCourseContext({
          courseId: ticket.courseId || ticket.course_id,
          courseTitle: ticket.course?.title || ticket.courseTitle || ticket.course_title,
          enrolledCourses: ticket.enrolledCourses || [],
        });

  return {
    ...ticket,
    courseContextLabel: ctx.courseContextLabel,
    enrolledCourses: ctx.enrolledCourses,
    isEnrolledInAnyCourse: ctx.isEnrolledInAnyCourse,
    messages,
  };
}

export function getCachedStudentTicketsSnapshot(studentId: string): SupportTicket[] | undefined {
  if (!studentId) return undefined;
  return getCachedValue<SupportTicket[]>(`support:student:${studentId}`, true);
}

export function getCachedStaffTicketsSnapshot(userId = '', role = 'teacher'): SupportTicket[] | undefined {
  return getCachedValue<SupportTicket[]>(`support:staff:${role}:${userId}`, true);
}

/**
 * Fetch all tickets for a specific student
 */
export async function getStudentTickets(studentId: string, forceRefresh = false): Promise<SupportTicket[]> {
  if (!studentId) return [];
  return cachedFetch(
    `support:student:${studentId}`,
    async () => {
      try {
        const res = await fetch(`/api/support/tickets?studentId=${encodeURIComponent(studentId)}`, {
          cache: 'no-store',
        });

        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.tickets)) {
            const hydrated = data.tickets.map(hydrateTicket);
            saveLocalTickets(hydrated);
            return hydrated;
          }
        }
      } catch (err) {
        console.warn('getStudentTickets API error, using local fallback:', err);
      }

      const local = getLocalTickets().filter(
        (t) => t.student_id === studentId || t.studentId === studentId
      );
      return local
        .map(hydrateTicket)
        .sort(
          (a, b) =>
            new Date(b.createdAt || b.created_at || 0).getTime() -
            new Date(a.createdAt || a.created_at || 0).getTime()
        );
    },
    { ttlMs: 15_000, forceRefresh }
  );
}

/**
 * Fetch tickets for staff
 */
export async function getStaffTickets(
  userId: string = '',
  role: string = 'teacher',
  assignedCourseIds: string[] = [],
  forceRefresh = false
): Promise<SupportTicket[]> {
  return cachedFetch(
    `support:staff:${role}:${userId}`,
    async () => {
      try {
        const params = new URLSearchParams({
          role: role || 'teacher',
          assistantId: userId || '',
        });

        const [res, assistants] = await Promise.all([
          fetch(`/api/support/tickets?${params.toString()}`, {
            cache: 'no-store',
          }),
          role === 'assistant' && userId ? fetchAssistants().catch(() => []) : Promise.resolve([]),
        ]);

        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.tickets)) {
            let remoteTickets: SupportTicket[] = data.tickets.map(hydrateTicket);

            if (role === 'assistant' && userId) {
              try {
                const myProfile = assistants.find((a) => a.id === userId);
                const perm = myProfile?.permissions;

                const canTech = perm ? perm.canHandleTechnicalSupport ?? true : true;
                const canAcademic = perm ? perm.canHandleAcademicSupport ?? true : true;
                const canAllCourses = perm ? perm.canManageAllCourses ?? false : false;
                const assignedIds: string[] = perm?.assignedCourseIds || assignedCourseIds || [];

                remoteTickets = remoteTickets.filter((ticket: any) => {
                  if (
                    ticket.assignedToAssistantId === userId ||
                    ticket.assigned_to_assistant_id === userId
                  ) {
                    return true;
                  }
                  if (ticket.ticketType === 'technical' || ticket.ticket_type === 'technical') {
                    return canTech;
                  }
                  if (ticket.ticketType === 'academic' || ticket.ticket_type === 'academic') {
                    if (!canAcademic) return false;
                    if (canAllCourses) return true;
                    const cId = ticket.courseId || ticket.course_id;
                    if (!cId) return true;
                    return assignedIds.includes(cId);
                  }
                  return true;
                });
              } catch {}
            }

            saveLocalTickets(remoteTickets);
            return remoteTickets;
          }
        }
      } catch (err) {
        console.warn('getStaffTickets API error, using local fallback:', err);
      }

      const local = getLocalTickets();
      return local
        .map(hydrateTicket)
        .sort(
          (a, b) =>
            new Date(b.createdAt || b.created_at || 0).getTime() -
            new Date(a.createdAt || a.created_at || 0).getTime()
        );
    },
    { ttlMs: 15_000, forceRefresh }
  );
}

/**
 * Create a new support ticket (with optional image attachments)
 */
export async function createTicket(data: {
  student_id: string;
  course_id?: string;
  ticket_type: 'technical' | 'academic';
  subject: string;
  description: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  student_name?: string;
  student_phone?: string;
  course_title?: string;
  attachments?: string[];
  attachment_url?: string | null;
}): Promise<SupportTicket> {
  const serializedAttachment = serializeSupportAttachments(data.attachments || data.attachment_url);

  const res = await fetch('/api/support/tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      studentId: data.student_id,
      studentName: data.student_name,
      studentPhone: data.student_phone,
      courseId: data.course_id,
      ticketType: data.ticket_type,
      subject: data.subject,
      description: data.description,
      priority: data.priority,
      attachmentUrl: serializedAttachment,
      attachments: data.attachments,
    }),
  });

  const resData = await res.json().catch(() => ({}));
  if (!res.ok || !resData.success || !resData.ticket) {
    throw new Error(resData?.error || 'تعذر إنشاء تذكرة الدعم، يرجى المحاولة مرة أخرى.');
  }

  const serverTicket = hydrateTicket(resData.ticket);
  const current = getLocalTickets().filter((t) => t.id !== serverTicket.id);
  saveLocalTickets([serverTicket, ...current]);
  invalidateCache('support:');
  return serverTicket;
}

/**
 * Get messages for a ticket
 */
export async function getTicketMessages(ticketId: string): Promise<TicketMessage[]> {
  try {
    const res = await fetch(`/api/support/messages?ticketId=${encodeURIComponent(ticketId)}`, {
      cache: 'no-store',
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.messages)) {
        return data.messages.map((m: TicketMessage) => ({
          ...m,
          attachments: m.attachments || parseSupportAttachments(m.attachmentUrl || m.attachment_url),
        }));
      }
    }
  } catch (err) {
    console.warn('getTicketMessages API error, using local fallback:', err);
  }

  const localMsgs = getLocalMessages().filter(
    (m) => m.ticket_id === ticketId || m.ticketId === ticketId
  );
  return localMsgs.sort(
    (a, b) =>
      new Date(a.createdAt || a.created_at || 0).getTime() -
      new Date(b.createdAt || b.created_at || 0).getTime()
  );
}

/**
 * Add a message to a ticket (supports text AND/OR up to 3 image attachments)
 */
export async function addTicketMessage(
  ticketId: string,
  arg2: string | { id?: string; name?: string; role?: string; fullName?: string },
  arg3?: string,
  arg4?: string,
  arg5?: string,
  arg6?: string | string[] | null
): Promise<TicketMessage> {
  let senderId = 'anonymous';
  let senderRole: TicketMessage['sender_role'] = 'student';
  let senderName = 'مستخدم';
  let message = '';
  let attachmentInput: string | string[] | null | undefined = undefined;

  if (typeof arg2 === 'object' && arg2 !== null) {
    senderId = arg2.id || 'anonymous';
    senderRole = (arg2.role as any) || 'student';
    senderName =
      arg2.name ||
      arg2.fullName ||
      (senderRole === 'teacher'
        ? 'مستر محمد رضوان'
        : senderRole === 'assistant'
        ? 'فريق المساعدين'
        : 'طالب');
    message = arg3 || '';
    attachmentInput = arg4 || arg6;
  } else {
    senderId = arg2 || 'anonymous';
    senderRole = (arg3 as any) || 'student';
    message = arg4 || '';
    senderName =
      arg5 ||
      (senderRole === 'teacher'
        ? 'مستر محمد رضوان'
        : senderRole === 'assistant'
        ? 'فريق المساعدين'
        : 'طالب');
    attachmentInput = arg6;
  }

  const serializedAttachment = serializeSupportAttachments(attachmentInput);

  const res = await fetch('/api/support/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ticketId,
      senderId,
      senderRole,
      senderName,
      message,
      attachmentUrl: serializedAttachment,
      attachments: Array.isArray(attachmentInput) ? attachmentInput : undefined,
    }),
  });

  const resData = await res.json().catch(() => ({}));
  if (!res.ok || !resData.success || !resData.message) {
    throw new Error(resData?.error || 'تعذر إرسال الرسالة، يرجى المحاولة مرة أخرى.');
  }

  const savedMsg: TicketMessage = {
    ...resData.message,
    attachments:
      resData.message.attachments ||
      parseSupportAttachments(resData.message.attachmentUrl || resData.message.attachment_url),
  };

  const allMsgs = getLocalMessages();
  saveLocalMessages([...allMsgs.filter((m) => m.id !== savedMsg.id), savedMsg]);

  const now = savedMsg.createdAt || new Date().toISOString();
  const isStaff =
    senderRole === 'teacher' || senderRole === 'assistant' || senderRole === 'super_admin';
  const allTickets = getLocalTickets();
  const updatedTickets = allTickets.map((t) => {
    if (t.id === ticketId) {
      return {
        ...t,
        status: isStaff && t.status === 'open' ? ('in_progress' as const) : t.status,
        updated_at: now,
        updatedAt: now,
      };
    }
    return t;
  });
  saveLocalTickets(updatedTickets);
  invalidateCache('support:');

  return savedMsg;
}

/**
 * Update ticket status
 */
export async function updateTicketStatus(
  ticketId: string,
  status: 'open' | 'in_progress' | 'resolved' | 'closed',
  assignedToOrActor?: { id?: string; name?: string; role?: string } | { id: string; name: string } | null,
  _actor?: { id?: string; name?: string; role?: string }
): Promise<SupportTicket | null> {
  let assignedTo: { id: string; name: string } | null = null;
  if (assignedToOrActor && 'id' in assignedToOrActor && 'name' in assignedToOrActor) {
    assignedTo = assignedToOrActor as { id: string; name: string };
  }

  const res = await fetch('/api/support/tickets', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ticketId,
      status,
      assignedToAssistantId: assignedTo ? assignedTo.id : undefined,
    }),
  });

  const resData = await res.json().catch(() => ({}));
  if (!res.ok || !resData.success || !resData.ticket) {
    throw new Error(resData?.error || 'تعذر تحديث حالة التذكرة.');
  }

  const serverTicket = hydrateTicket(resData.ticket);
  const allTickets = getLocalTickets();
  saveLocalTickets(allTickets.map((t) => (t.id === ticketId ? serverTicket : t)));
  invalidateCache('support:');
  return serverTicket;
}

/**
 * Assign ticket to assistant
 */
export async function assignTicketToAssistant(
  ticketId: string,
  assistantId: string,
  _assistantName: string,
  _actor?: { id?: string; name?: string; role?: string }
): Promise<SupportTicket | null> {
  const res = await fetch('/api/support/tickets', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ticketId,
      status: 'in_progress',
      assignedToAssistantId: assistantId,
    }),
  });

  const resData = await res.json().catch(() => ({}));
  if (!res.ok || !resData.success || !resData.ticket) {
    throw new Error(resData?.error || 'تعذر تكليف المساعد بالتذكرة.');
  }

  const serverTicket = hydrateTicket(resData.ticket);
  const allTickets = getLocalTickets();
  saveLocalTickets(allTickets.map((t) => (t.id === ticketId ? serverTicket : t)));
  invalidateCache('support:');
  return serverTicket;
}

// Aliases and Compatibility Exports
export type SupportTicketData = SupportTicket;
export type TicketData = SupportTicket;
export const fetchStudentTickets = getStudentTickets;
export const fetchStaffTickets = getStaffTickets;
export const fetchSupportTickets = getStaffTickets;
export const fetchTicketMessages = getTicketMessages;
export const sendTicketMessage = addTicketMessage;
export const changeTicketStatus = updateTicketStatus;
export const assignTicket = assignTicketToAssistant;

export async function createSupportTicket(data: {
  studentId?: string;
  student_id?: string;
  courseId?: string;
  course_id?: string;
  ticketType?: 'technical' | 'academic';
  ticket_type?: 'technical' | 'academic';
  subject: string;
  description: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  studentName?: string;
  student_name?: string;
  studentPhone?: string;
  courseTitle?: string;
  course_title?: string;
  attachments?: string[];
  attachmentUrl?: string | null;
}): Promise<SupportTicket> {
  return createTicket({
    student_id: (data.studentId || data.student_id || '') as string,
    course_id: data.courseId || data.course_id || undefined,
    ticket_type: (data.ticketType || data.ticket_type || 'technical') as 'technical' | 'academic',
    subject: data.subject,
    description: data.description,
    priority: data.priority,
    student_name: data.studentName || data.student_name,
    student_phone: data.studentPhone,
    course_title: data.courseTitle || data.course_title,
    attachments: data.attachments,
    attachment_url: data.attachmentUrl,
  });
}
