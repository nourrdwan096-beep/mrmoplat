import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  getServerSession,
  requireStaffSession,
  verifySameOriginRequest,
  type VerifiedServerSession,
} from '@/lib/serverAuth';
import { canAccessCourse } from '@/lib/assistantPermissions';
import {
  buildTicketCourseContext,
  formatStudentEducationSummary,
  parseSupportAttachments,
  serializeSupportAttachments,
} from '@/lib/supportAttachments';
import { dispatchPushSafely, sendPushToStaff, sendPushToUsers } from '@/lib/webPushServer';
import { checkAndConsumeRateLimit, isValidUuid, sanitizePlainText } from '@/lib/securityGuard';
import { secureRandomInt } from '@/lib/cryptoRandom';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TEACHER_ID = 'a0000000-0000-4000-8000-000000000001';
const ALLOWED_TICKET_STATUSES = new Set(['open', 'in_progress', 'resolved', 'closed']);
const ALLOWED_TICKET_PRIORITIES = new Set(['low', 'normal', 'high', 'urgent']);
const ALLOWED_TICKET_TYPES = new Set(['academic', 'technical']);

function canAssistantAccessTicket(session: VerifiedServerSession, ticket: any): boolean {
  if (session.isTeacher) return true;
  if (session.role !== 'assistant') return false;
  if (ticket.assigned_to_assistant_id === session.id) return true;

  const matrix = session.assistantMatrix;
  if (ticket.ticket_type === 'technical') {
    return Boolean(matrix?.canHandleTechnicalSupport);
  }
  if (ticket.ticket_type === 'academic') {
    if (!matrix?.canHandleAcademicSupport) return false;
    if (!ticket.course_id) return true;
    return canAccessCourse(matrix, ticket.course_id);
  }
  return false;
}

async function fetchEnrolledCoursesByStudentMap(
  studentIds: string[]
): Promise<Map<string, Array<{ id: string; title: string }>>> {
  const map = new Map<string, Array<{ id: string; title: string }>>();
  const cleanIds = Array.from(new Set(studentIds.filter(Boolean)));
  if (cleanIds.length === 0) return map;

  try {
    const { data } = await supabaseAdmin
      .from('course_enrollments')
      .select('student_id, course_id, courses(id, title)')
      .in('student_id', cleanIds)
      .eq('is_active', true);

    (data || []).forEach((row: any) => {
      const sid = row.student_id;
      const courseObj = Array.isArray(row.courses) ? row.courses[0] : row.courses;
      const cid = courseObj?.id || row.course_id;
      const cTitle = courseObj?.title;
      if (!sid || !cid || !cTitle) return;

      const list = map.get(sid) || [];
      if (!list.some((c) => c.id === cid)) {
        list.push({ id: cid, title: cTitle });
      }
      map.set(sid, list);
    });
  } catch (err) {
    console.warn('fetchEnrolledCoursesByStudentMap warning:', err);
  }

  return map;
}

function formatTicket(
  ticket: any,
  enrolledMap?: Map<string, Array<{ id: string; title: string }>>
) {
  const student = Array.isArray(ticket?.student) ? ticket.student[0] || {} : ticket?.student || {};
  const course = Array.isArray(ticket?.course) ? ticket.course[0] || {} : ticket?.course || {};
  const assignedAssistant = Array.isArray(ticket?.assigned_assistant)
    ? ticket.assigned_assistant[0] || {}
    : ticket?.assigned_assistant || {};

  const messages = (ticket.messages || [])
    .slice()
    .sort((a: any, b: any) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime())
    .map((m: any) => {
      let senderName = 'فريق الدعم';
      if (m.sender_role === 'student') {
        senderName = student.full_name || 'الطالب';
      } else if (m.sender_role === 'teacher' || m.sender_role === 'super_admin') {
        senderName = 'مستر / محمد رضوان';
      } else if (m.sender_role === 'assistant') {
        senderName = assignedAssistant.full_name || 'فريق المساعدين';
      }

      const attachments = parseSupportAttachments(m.attachment_url);

      return {
        id: m.id,
        ticketId: m.ticket_id,
        ticket_id: m.ticket_id,
        senderId: m.sender_id,
        sender_id: m.sender_id,
        senderRole: m.sender_role,
        sender_role: m.sender_role,
        senderName,
        message: m.message,
        attachmentUrl: m.attachment_url,
        attachment_url: m.attachment_url,
        attachments,
        createdAt: m.created_at,
        created_at: m.created_at,
      };
    });

  const enrolledList = enrolledMap?.get(ticket.student_id) || [];
  const context = buildTicketCourseContext({
    courseId: ticket.course_id,
    courseTitle: course.title || null,
    enrolledCourses: enrolledList,
  });

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const studentEducationSummary = formatStudentEducationSummary(
    student.stage,
    student.grade,
    student.education_type
  );

  return {
    id: ticket.id,
    ticketNumber: ticket.ticket_number,
    ticket_number: ticket.ticket_number,
    studentId: ticket.student_id,
    student_id: ticket.student_id,
    studentName: student.full_name || 'طالب مسجل بالمنصة',
    studentPhone: student.phone || '',
    studentStage: student.stage || 'high',
    studentGrade: student.grade || 3,
    studentEducationType: student.education_type || 'general',
    studentEducationSummary,
    courseId: ticket.course_id,
    course_id: ticket.course_id,
    courseTitle: context.courseContextLabel,
    course_title: context.courseContextLabel,
    courseContextLabel: context.courseContextLabel,
    enrolledCourses: context.enrolledCourses,
    isEnrolledInAnyCourse: context.isEnrolledInAnyCourse,
    ticketType: ticket.ticket_type || 'technical',
    ticket_type: ticket.ticket_type || 'technical',
    subject: ticket.subject,
    description: ticket.description,
    status: ticket.status || 'open',
    priority: ticket.priority || 'normal',
    assignedToAssistantId: ticket.assigned_to_assistant_id,
    assigned_to_assistant_id: ticket.assigned_to_assistant_id,
    assignedAssistantName: assignedAssistant.full_name || null,
    lastSenderRole: lastMessage?.senderRole || 'student',
    messagesCount: messages.length,
    hasAttachments: messages.some((m: any) => Array.isArray(m.attachments) && m.attachments.length > 0),
    createdAt: ticket.created_at,
    created_at: ticket.created_at,
    updatedAt: ticket.updated_at,
    updated_at: ticket.updated_at,
    student: {
      id: student.id || ticket.student_id,
      fullName: student.full_name || 'طالب مسجل بالمنصة',
      full_name: student.full_name || 'طالب مسجل بالمنصة',
      phone: student.phone || '',
      stage: student.stage,
      grade: student.grade,
      educationType: student.education_type,
      education_type: student.education_type,
    },
    course: ticket.course_id
      ? {
          id: course.id || ticket.course_id,
          title: course.title || 'كورس دراسي',
        }
      : null,
    assigned_assistant: ticket.assigned_to_assistant_id
      ? {
          id: assignedAssistant.id || ticket.assigned_to_assistant_id,
          fullName: assignedAssistant.full_name || 'مساعد',
          full_name: assignedAssistant.full_name || 'مساعد',
        }
      : null,
    messages,
  };
}

// GET: Fetch tickets with complete student/course relationships
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized', tickets: [] }, { status: 401 });
    }

    const getRl = await checkAndConsumeRateLimit({
      scope: 'support_tickets_get',
      identifier: session.id,
      maxAttempts: 60,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!getRl.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests', tickets: [] }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get('studentId') || searchParams.get('student_id');
    const status = searchParams.get('status');
    const ticketType = searchParams.get('type') || searchParams.get('ticket_type');
    const courseId = searchParams.get('courseId') || searchParams.get('course_id');
    const ticketId = searchParams.get('ticketId') || searchParams.get('id');

    let query = supabaseAdmin
      .from('support_tickets')
      .select(`
        *,
        student:profiles!support_tickets_student_id_fkey(id, full_name, phone, stage, grade, education_type),
        course:courses(id, title),
        assigned_assistant:profiles!support_tickets_assigned_to_assistant_id_fkey(id, full_name),
        messages:ticket_messages(*)
      `)
      .order('updated_at', { ascending: false });

    if (ticketId) {
      if (!isValidUuid(ticketId)) {
        return NextResponse.json({ success: false, error: 'Invalid ticketId', tickets: [] }, { status: 400 });
      }
      query = query.eq('id', ticketId);
    }

    if (!session.isStaff) {
      query = query.eq('student_id', session.id);
    } else if (studentId) {
      if (!isValidUuid(studentId)) {
        return NextResponse.json({ success: false, error: 'Invalid studentId', tickets: [] }, { status: 400 });
      }
      query = query.eq('student_id', studentId);
    }

    if (courseId === 'none') {
      query = query.is('course_id', null);
    } else if (courseId && courseId !== 'all') {
      if (!isValidUuid(courseId)) {
        return NextResponse.json({ success: false, error: 'Invalid courseId', tickets: [] }, { status: 400 });
      }
      query = query.eq('course_id', courseId);
    }

    if (ticketType && ticketType !== 'all') {
      if (!ALLOWED_TICKET_TYPES.has(ticketType)) {
        return NextResponse.json({ success: false, error: 'Invalid ticketType', tickets: [] }, { status: 400 });
      }
      query = query.eq('ticket_type', ticketType);
    }

    if (status && status !== 'all') {
      if (!ALLOWED_TICKET_STATUSES.has(status)) {
        return NextResponse.json({ success: false, error: 'Invalid status', tickets: [] }, { status: 400 });
      }
      query = query.eq('status', status);
    }

    if (session.role === 'assistant') {
      if (!isValidUuid(session.id)) {
        return NextResponse.json({ success: false, error: 'Invalid session', tickets: [] }, { status: 403 });
      }
      query = query.or(`assigned_to_assistant_id.eq.${session.id},assigned_to_assistant_id.is.null`);
    }

    const { data, error } = await query;

    if (error) {
      console.error('API /api/support/tickets GET error:', error);
      return NextResponse.json({ success: false, error: error.message, tickets: [] }, { status: 500 });
    }

    const rawRows = (data || []).filter((t: any) =>
      session.role === 'assistant' ? canAssistantAccessTicket(session, t) : true
    );

    const enrolledMap = await fetchEnrolledCoursesByStudentMap(
      rawRows.map((t: any) => t.student_id)
    );

    const tickets = rawRows.map((t: any) => formatTicket(t, enrolledMap));
    return NextResponse.json({ success: true, tickets });
  } catch (err: any) {
    console.error('API /api/support/tickets GET fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message, tickets: [] }, { status: 500 });
  }
}

// POST: Create a new support ticket (supports optional image attachment(s) & works for any registered student)
export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'support_ticket_create',
      identifier: session.id,
      maxAttempts: 15,
      windowMs: 10 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: 'تم إرسال عدد كبير من تذاكر الدعم مؤخراً. يرجى الانتظار قليلاً.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const {
      studentId,
      student_id,
      studentName,
      studentPhone,
      courseId,
      course_id,
      ticketType,
      ticket_type,
      subject,
      description,
      priority,
      attachmentUrl,
      attachment_url,
      attachments,
    } = body || {};

    const rawStudentId = session.isStaff ? (studentId || student_id) : session.id;
    if (session.isStaff && rawStudentId && (typeof rawStudentId !== 'string' || !isValidUuid(rawStudentId))) {
      return NextResponse.json({ success: false, error: 'معرف الطالب غير صالح' }, { status: 400 });
    }
    const rawCourseId = courseId || course_id;
    if (rawCourseId && rawCourseId !== 'all' && rawCourseId !== 'none' && (typeof rawCourseId !== 'string' || !isValidUuid(rawCourseId))) {
      return NextResponse.json({ success: false, error: 'معرف الكورس غير صالح' }, { status: 400 });
    }
    const finalPriority = typeof priority === 'string' && ALLOWED_TICKET_PRIORITIES.has(priority) ? priority : 'normal';
    const finalType: 'academic' | 'technical' =
      ticketType === 'academic' || ticket_type === 'academic' ? 'academic' : 'technical';
    const cleanSubject = sanitizePlainText(subject, 220);
    const serializedAttachment = serializeSupportAttachments(
      attachments || attachmentUrl || attachment_url
    );
    const cleanDesc =
      sanitizePlainText(description, 4000) || (serializedAttachment ? '📎 صورة مرفقة توضح الاستفسار' : '');

    if (!cleanSubject || (!cleanDesc && !serializedAttachment)) {
      return NextResponse.json(
        { success: false, error: 'عنوان التذكرة وتفاصيلها (أو صورة مرفقة) مطلوبان' },
        { status: 400 }
      );
    }

    let resolvedStudentId = rawStudentId || session.id;
    if (resolvedStudentId) {
      const { data: pCheck } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('id', resolvedStudentId)
        .maybeSingle();

      if (!pCheck && studentPhone && session.isStaff) {
        const { data: byPhone } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('phone', String(studentPhone).trim().slice(0, 20))
          .maybeSingle();
        if (byPhone) resolvedStudentId = byPhone.id;
      }
    }

    // Validate course_id if supplied
    let validCourseId: string | null = null;
    if (rawCourseId && rawCourseId !== 'all' && rawCourseId !== 'none') {
      const { data: cCheck } = await supabaseAdmin
        .from('courses')
        .select('id')
        .eq('id', rawCourseId)
        .maybeSingle();
      if (cCheck) {
        validCourseId = cCheck.id;
      }
    }

    const newTicketId = crypto.randomUUID();
    const ticketNumber = secureRandomInt(1000, 9999);
    const nowIso = new Date().toISOString();

    const { data: insertedTicket, error: ticketError } = await supabaseAdmin
      .from('support_tickets')
      .insert([
        {
          id: newTicketId,
          ticket_number: ticketNumber,
          student_id: resolvedStudentId,
          course_id: validCourseId,
          ticket_type: finalType,
          subject: cleanSubject,
          description: cleanDesc,
          status: 'open',
          priority: finalPriority,
          assigned_to_assistant_id: null,
          created_at: nowIso,
          updated_at: nowIso,
        },
      ])
      .select(`
        *,
        student:profiles!support_tickets_student_id_fkey(id, full_name, phone, stage, grade, education_type),
        course:courses(id, title),
        assigned_assistant:profiles!support_tickets_assigned_to_assistant_id_fkey(id, full_name)
      `)
      .single();

    if (ticketError) {
      console.error('API /api/support/tickets POST insert error:', ticketError);
      return NextResponse.json({ success: false, error: ticketError.message }, { status: 500 });
    }

    const initialMsgId = crypto.randomUUID();
    const { error: msgErr } = await supabaseAdmin.from('ticket_messages').insert([
      {
        id: initialMsgId,
        ticket_id: newTicketId,
        sender_id: resolvedStudentId,
        sender_role: 'student',
        message: cleanDesc,
        attachment_url: serializedAttachment,
        created_at: nowIso,
      },
    ]);

    if (msgErr) {
      console.error('API /api/support/tickets POST initial message error:', msgErr);
    }

    const enrolledMap = await fetchEnrolledCoursesByStudentMap([resolvedStudentId]);

    const formatted = formatTicket(
      {
        ...insertedTicket,
        messages: [
          {
            id: initialMsgId,
            ticket_id: newTicketId,
            sender_id: resolvedStudentId,
            sender_role: 'student',
            message: cleanDesc,
            attachment_url: serializedAttachment,
            created_at: nowIso,
          },
        ],
      },
      enrolledMap
    );

    // Real Background Web Push to Teacher & Authorized Assistants
    const typeLabel = finalType === 'academic' ? 'أكاديمي 📚' : 'فني 🛠️';
    const studentLabel = formatted.studentName || studentName || 'طالب';
    const courseLabel = formatted.courseContextLabel;
    const pushTitle = `تذكرة دعم ${typeLabel} جديدة (#${ticketNumber})`;
    const pushBody = `${studentLabel} (${courseLabel}): ${cleanSubject}`;

    await dispatchPushSafely(
      Promise.allSettled([
        sendPushToUsers([TEACHER_ID], {
          title: pushTitle,
          body: pushBody,
          url: `/teacher/support?ticketId=${newTicketId}`,
          tag: `support_ticket_${newTicketId}`,
          requireInteraction: finalPriority === 'urgent' || finalPriority === 'high',
        }),
        sendPushToStaff(
          {
            title: pushTitle,
            body: pushBody,
            url: `/assistant/support?ticketId=${newTicketId}`,
            tag: `support_ticket_${newTicketId}`,
            requireInteraction: finalPriority === 'urgent' || finalPriority === 'high',
          },
          {
            includeTeacher: false,
            requiredSupportType: finalType,
            courseId: validCourseId,
          }
        ),
      ])
    );

    return NextResponse.json({ success: true, ticket: formatted });
  } catch (err: any) {
    console.error('API /api/support/tickets POST fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}

// PATCH: Update ticket status, priority, or assigned assistant
export async function PATCH(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }
    const staff = await requireStaffSession();
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }
    const body = await req.json();
    const {
      ticketId,
      id,
      status,
      assignedToAssistantId,
      assigned_to_assistant_id,
      priority,
    } = body || {};

    const targetId = ticketId || id;
    if (!targetId || typeof targetId !== 'string' || !isValidUuid(targetId)) {
      return NextResponse.json({ success: false, error: 'معرف التذكرة غير صالح' }, { status: 400 });
    }

    if (status !== undefined && (typeof status !== 'string' || !ALLOWED_TICKET_STATUSES.has(status))) {
      return NextResponse.json({ success: false, error: 'حالة التذكرة غير صالحة' }, { status: 400 });
    }

    if (priority !== undefined && (typeof priority !== 'string' || !ALLOWED_TICKET_PRIORITIES.has(priority))) {
      return NextResponse.json({ success: false, error: 'أولوية التذكرة غير صالحة' }, { status: 400 });
    }

    const { data: existingTicket } = await supabaseAdmin
      .from('support_tickets')
      .select('id, ticket_type, course_id, assigned_to_assistant_id, student_id, ticket_number, subject')
      .eq('id', targetId)
      .maybeSingle();

    if (!existingTicket) {
      return NextResponse.json({ success: false, error: 'التذكرة غير موجودة' }, { status: 404 });
    }

    if (!staff.isTeacher && !canAssistantAccessTicket(staff, existingTicket)) {
      return NextResponse.json({ success: false, error: 'غير مصرح لك بتعديل هذه التذكرة' }, { status: 403 });
    }

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (status) updates.status = status;
    if (priority) updates.priority = priority;

    const asstId = assignedToAssistantId !== undefined ? assignedToAssistantId : assigned_to_assistant_id;
    let resolvedAssignedAssistantId: string | null = null;
    if (asstId !== undefined) {
      if (!staff.isTeacher) {
        return NextResponse.json({ success: false, error: 'تعيين المساعدين متاح للمعلم فقط' }, { status: 403 });
      }
      if (asstId === null || asstId === '') {
        updates.assigned_to_assistant_id = null;
      } else {
        if (typeof asstId !== 'string' || !isValidUuid(asstId)) {
          return NextResponse.json({ success: false, error: 'معرف المساعد غير صالح' }, { status: 400 });
        }
        const { data: asstProfile } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('id', asstId)
          .eq('role', 'assistant')
          .maybeSingle();

        if (!asstProfile) {
          return NextResponse.json({ success: false, error: 'حساب المساعد غير موجود' }, { status: 404 });
        }

        resolvedAssignedAssistantId = asstProfile.id;
        updates.assigned_to_assistant_id = resolvedAssignedAssistantId;
      }
    }

    const { data: updated, error } = await supabaseAdmin
      .from('support_tickets')
      .update(updates)
      .eq('id', targetId)
      .select(`
        *,
        student:profiles!support_tickets_student_id_fkey(id, full_name, phone, stage, grade, education_type),
        course:courses(id, title),
        assigned_assistant:profiles!support_tickets_assigned_to_assistant_id_fkey(id, full_name),
        messages:ticket_messages(*)
      `)
      .single();

    if (error) {
      console.error('API /api/support/tickets PATCH error:', error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const enrolledMap = await fetchEnrolledCoursesByStudentMap([updated.student_id]);
    const formatted = formatTicket(updated, enrolledMap);

    // Notify assigned assistant or student when resolved (awaited safely)
    const patchPushes: Promise<unknown>[] = [];
    if (resolvedAssignedAssistantId) {
      patchPushes.push(
        sendPushToStaff(
          {
            title: `تم تكليفك بتذكرة دعم #${updated.ticket_number} 📋`,
            body: `${formatted.studentName}: ${updated.subject}`,
            url: `/assistant/support?ticketId=${updated.id}`,
            tag: `support_assign_${updated.id}_${resolvedAssignedAssistantId}`,
          },
          {
            includeTeacher: false,
            specificAssistantId: resolvedAssignedAssistantId,
          }
        )
      );
    }

    if (status === 'resolved' && updated.student_id) {
      patchPushes.push(
        sendPushToUsers([updated.student_id], {
          title: `تم حل تذكرة الدعم #${updated.ticket_number} ✅`,
          body: `أصبح وضع تذكرتك "${updated.subject}" الآن: تم الحل.`,
          url: `/student/support?ticketId=${updated.id}`,
          tag: `support_resolved_${updated.id}`,
        })
      );
    }

    if (patchPushes.length > 0) {
      await dispatchPushSafely(Promise.allSettled(patchPushes));
    }

    return NextResponse.json({ success: true, ticket: formatted });
  } catch (err: any) {
    console.error('API /api/support/tickets PATCH fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}
