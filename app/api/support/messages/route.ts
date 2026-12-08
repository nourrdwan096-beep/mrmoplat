import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import { getServerSession, verifySameOriginRequest, type VerifiedServerSession } from '@/lib/serverAuth';
import { canAccessCourse } from '@/lib/assistantPermissions';
import { parseSupportAttachments, serializeSupportAttachments } from '@/lib/supportAttachments';
import { dispatchPushSafely, sendPushToStaff, sendPushToUsers } from '@/lib/webPushServer';
import { checkAndConsumeRateLimit, isValidUuid, sanitizePlainText } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TEACHER_ID = 'a0000000-0000-4000-8000-000000000001';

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

// GET: Fetch messages for a specific ticket (owner or authorized staff only)
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized', messages: [] }, { status: 401 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'support_msg_get',
      identifier: session.id,
      maxAttempts: 90,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'تم إرسال طلبات كثيرة جداً، يرجى الانتظار قليلاً.', messages: [] }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const ticketId = searchParams.get('ticketId') || searchParams.get('ticket_id');

    if (!ticketId || !isValidUuid(ticketId)) {
      return NextResponse.json({ success: false, error: 'معرف التذكرة غير صالح' }, { status: 400 });
    }

    const { data: ticket } = await supabaseAdmin
      .from('support_tickets')
      .select(`
        id,
        student_id,
        ticket_type,
        course_id,
        assigned_to_assistant_id,
        student:profiles!support_tickets_student_id_fkey(full_name),
        assigned_assistant:profiles!support_tickets_assigned_to_assistant_id_fkey(full_name)
      `)
      .eq('id', ticketId)
      .maybeSingle();

    if (!ticket) {
      return NextResponse.json({ success: false, error: 'التذكرة غير موجودة', messages: [] }, { status: 404 });
    }

    if (!session.isStaff && ticket.student_id !== session.id) {
      return NextResponse.json({ success: false, error: 'غير مصرح بعرض هذه المحادثة', messages: [] }, { status: 403 });
    }
    if (session.role === 'assistant' && !canAssistantAccessTicket(session, ticket)) {
      return NextResponse.json({ success: false, error: 'غير مصرح للمساعد بعرض هذه التذكرة', messages: [] }, { status: 403 });
    }

    const { data: messages, error } = await supabaseAdmin
      .from('ticket_messages')
      .select('*')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('API /api/support/messages GET error:', error);
      return NextResponse.json({ success: false, error: error.message, messages: [] }, { status: 500 });
    }

    const studentObj = Array.isArray((ticket as any)?.student) ? (ticket as any).student[0] : (ticket as any)?.student;
    const asstObj = Array.isArray((ticket as any)?.assigned_assistant)
      ? (ticket as any).assigned_assistant[0]
      : (ticket as any)?.assigned_assistant;
    const studentName = studentObj?.full_name || 'الطالب';
    const assistantName = asstObj?.full_name || 'فريق المساعدين';

    const formatted = (messages || []).map((m: any) => {
      let senderName = 'فريق الدعم';
      if (m.sender_role === 'student') {
        senderName = studentName;
      } else if (m.sender_role === 'teacher' || m.sender_role === 'super_admin') {
        senderName = 'مستر / محمد رضوان';
      } else if (m.sender_role === 'assistant') {
        senderName = assistantName;
      }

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
        attachments: parseSupportAttachments(m.attachment_url),
        createdAt: m.created_at,
        created_at: m.created_at,
      };
    });

    return NextResponse.json({ success: true, messages: formatted });
  } catch (err: any) {
    console.error('API /api/support/messages GET fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message, messages: [] }, { status: 500 });
  }
}

// POST: Add a new message (text and/or validated image attachments) + trigger real Web Push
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
      scope: 'support_msg_post',
      identifier: session.id,
      maxAttempts: 45,
      windowMs: 10 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: 'تم إرسال رسائل كثيرة في وقت قصير. يرجى الانتظار قليلاً.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const {
      ticketId,
      ticket_id,
      message,
      attachmentUrl,
      attachment_url,
      attachments,
    } = body || {};

    const targetTicketId = ticketId || ticket_id;
    const serializedAttachment = serializeSupportAttachments(
      attachments || attachmentUrl || attachment_url
    );
    const cleanMsg =
      sanitizePlainText(message, 4000) || (serializedAttachment ? '📎 صورة مرفقة' : '');

    if (!targetTicketId || !isValidUuid(targetTicketId) || !cleanMsg) {
      return NextResponse.json(
        { success: false, error: 'معرف التذكرة الصالح والرسالة أو الصورة المرفقة مطلوبان' },
        { status: 400 }
      );
    }

    const { data: ticket } = await supabaseAdmin
      .from('support_tickets')
      .select(`
        id,
        ticket_number,
        subject,
        status,
        ticket_type,
        course_id,
        student_id,
        assigned_to_assistant_id,
        course:courses(title),
        student:profiles!support_tickets_student_id_fkey(full_name)
      `)
      .eq('id', targetTicketId)
      .maybeSingle();

    if (!ticket) {
      return NextResponse.json({ success: false, error: 'التذكرة غير موجودة' }, { status: 404 });
    }

    if (!session.isStaff && ticket.student_id !== session.id) {
      return NextResponse.json({ success: false, error: 'غير مصرح بالرد على هذه التذكرة' }, { status: 403 });
    }
    if (session.role === 'assistant' && !canAssistantAccessTicket(session, ticket)) {
      return NextResponse.json({ success: false, error: 'غير مصرح للمساعد بالرد على هذه التذكرة' }, { status: 403 });
    }

    const finalRole = session.isTeacher ? 'teacher' : session.isStaff ? 'assistant' : 'student';
    const resolvedSenderId = session.id;
    const nowIso = new Date().toISOString();

    const newMsgId = crypto.randomUUID();
    const { data: insertedMsg, error: insertError } = await supabaseAdmin
      .from('ticket_messages')
      .insert([
        {
          id: newMsgId,
          ticket_id: targetTicketId,
          sender_id: resolvedSenderId,
          sender_role: finalRole,
          message: cleanMsg,
          attachment_url: serializedAttachment,
          created_at: nowIso,
        },
      ])
      .select()
      .single();

    if (insertError) {
      console.error('API /api/support/messages POST error:', insertError);
      return NextResponse.json({ success: false, error: insertError.message }, { status: 500 });
    }

    // Update ticket status cleanly: staff reply -> in_progress (if open); student reply on resolved/closed -> in_progress
    const ticketUpdates: Record<string, any> = { updated_at: nowIso };
    if (session.isStaff && ticket.status === 'open') {
      ticketUpdates.status = 'in_progress';
    } else if (!session.isStaff && (ticket.status === 'resolved' || ticket.status === 'closed')) {
      ticketUpdates.status = 'in_progress';
    }

    await supabaseAdmin
      .from('support_tickets')
      .update(ticketUpdates)
      .eq('id', targetTicketId);

    const parsedAttachments = parseSupportAttachments(insertedMsg.attachment_url);
    const formatted = {
      id: insertedMsg.id,
      ticketId: insertedMsg.ticket_id,
      ticket_id: insertedMsg.ticket_id,
      senderId: insertedMsg.sender_id,
      sender_id: insertedMsg.sender_id,
      senderRole: insertedMsg.sender_role,
      sender_role: insertedMsg.sender_role,
      senderName:
        session.fullName ||
        (finalRole === 'teacher'
          ? 'مستر / محمد رضوان'
          : finalRole === 'assistant'
          ? 'فريق المساعدين'
          : 'الطالب'),
      message: insertedMsg.message,
      attachmentUrl: insertedMsg.attachment_url,
      attachment_url: insertedMsg.attachment_url,
      attachments: parsedAttachments,
      createdAt: insertedMsg.created_at,
      created_at: insertedMsg.created_at,
    };

    // Real Background Web Push notification
    const courseObj = Array.isArray((ticket as any).course) ? (ticket as any).course[0] : (ticket as any).course;
    const studentObj = Array.isArray((ticket as any).student) ? (ticket as any).student[0] : (ticket as any).student;
    const previewSnippet =
      parsedAttachments.length > 0 && cleanMsg === '📎 صورة مرفقة'
        ? 'أرسل صورة توضيحية جديدة 📷'
        : cleanMsg.slice(0, 120);

    if (session.isStaff) {
      // Notify Student
      if (ticket.student_id) {
        const senderTitle = finalRole === 'teacher' ? 'رد جديد من مستر محمد رضوان 💬' : 'رد جديد من فريق الدعم 💬';
        await dispatchPushSafely(
          sendPushToUsers([ticket.student_id], {
            title: `${senderTitle} (#${ticket.ticket_number})`,
            body: `${ticket.subject}: ${previewSnippet}`,
            url: `/student/support?ticketId=${ticket.id}`,
            tag: `support_reply_${ticket.id}`,
          })
        );
      }
    } else {
      // Student replied -> notify Teacher & Eligible Assistants
      const stuName = studentObj?.full_name || session.fullName || 'الطالب';
      const courseTag = courseObj?.title ? ` (${courseObj.title})` : ' (مسجل بالمنصة)';
      const staffPushBody = `${stuName}${courseTag}: ${previewSnippet}`;
      const staffPushTitle = `رد جديد من الطالب على التذكرة #${ticket.ticket_number} 💬`;

      await dispatchPushSafely(
        Promise.allSettled([
          sendPushToUsers([TEACHER_ID], {
            title: staffPushTitle,
            body: staffPushBody,
            url: `/teacher/support?ticketId=${ticket.id}`,
            tag: `support_stu_reply_${ticket.id}`,
          }),
          sendPushToStaff(
            {
              title: staffPushTitle,
              body: staffPushBody,
              url: `/assistant/support?ticketId=${ticket.id}`,
              tag: `support_stu_reply_${ticket.id}`,
            },
            {
              includeTeacher: false,
              requiredSupportType: ticket.ticket_type === 'academic' ? 'academic' : 'technical',
              courseId: ticket.course_id || null,
              specificAssistantId: ticket.assigned_to_assistant_id || null,
            }
          ),
        ])
      );
    }

    return NextResponse.json({ success: true, message: formatted });
  } catch (err: any) {
    console.error('API /api/support/messages POST fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}
