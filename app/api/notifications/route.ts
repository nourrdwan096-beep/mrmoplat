import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  getServerSession,
  hasAssistantStudentPerm,
  verifySameOriginRequest,
  type VerifiedServerSession,
} from '@/lib/serverAuth';
import { canAccessCourse } from '@/lib/assistantPermissions';
import { checkAndConsumeRateLimit, isValidUuid } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function canAssistantSeeSupportTicket(session: VerifiedServerSession, ticket: any): boolean {
  if (!ticket) return false;
  if (ticket.assigned_to_assistant_id === session.id) return true;
  if (ticket.assigned_to_assistant_id && ticket.assigned_to_assistant_id !== session.id) return false;
  const m = session.assistantMatrix;
  if (ticket.ticket_type === 'technical') {
    return Boolean(m?.canHandleTechnicalSupport);
  }
  if (ticket.ticket_type === 'academic') {
    if (!m?.canHandleAcademicSupport) return false;
    if (!ticket.course_id) return true;
    return canAccessCourse(m, ticket.course_id);
  }
  return false;
}

const READ_TRACKER_TITLE = '__sys_notification_read_ids__';

/**
 * Retrieve user's globally marked-as-read notification IDs from database
 */
async function getUserReadNotificationIds(userId: string): Promise<Set<string>> {
  if (!userId) return new Set();
  try {
    const { data } = await supabaseAdmin
      .from('student_sketch_notes')
      .select('content')
      .eq('student_id', userId)
      .eq('title', READ_TRACKER_TITLE)
      .maybeSingle();

    if (data?.content) {
      const parsed = JSON.parse(data.content);
      if (Array.isArray(parsed)) {
        return new Set(parsed);
      }
    }
  } catch (err) {
    console.warn('Error reading global notification reads from DB:', err);
  }
  return new Set();
}

/**
 * Persist user's read notification IDs into the database
 */
async function saveUserReadNotificationIds(userId: string, newReadIds: string[]): Promise<string[]> {
  if (!userId || !newReadIds || newReadIds.length === 0) return [];
  try {
    const currentSet = await getUserReadNotificationIds(userId);
    newReadIds.forEach((id) => {
      if (id) currentSet.add(id);
    });

    // Retain up to 800 read notification IDs per user
    const updatedArray = Array.from(currentSet).slice(-800);

    const { data: existing } = await supabaseAdmin
      .from('student_sketch_notes')
      .select('id')
      .eq('student_id', userId)
      .eq('title', READ_TRACKER_TITLE)
      .maybeSingle();

    if (existing?.id) {
      await supabaseAdmin
        .from('student_sketch_notes')
        .update({
          content: JSON.stringify(updatedArray),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
    } else {
      await supabaseAdmin
        .from('student_sketch_notes')
        .insert({
          student_id: userId,
          title: READ_TRACKER_TITLE,
          content: JSON.stringify(updatedArray),
        });
    }

    return updatedArray;
  } catch (err) {
    console.error('Error saving global notification reads to DB:', err);
    return [];
  }
}

/**
 * Remove specific notification ID from read list (mark as unread)
 */
async function markNotificationUnreadInDb(userId: string, notifId: string): Promise<string[]> {
  if (!userId || !notifId) return [];
  try {
    const currentSet = await getUserReadNotificationIds(userId);
    currentSet.delete(notifId);
    const updatedArray = Array.from(currentSet);

    const { data: existing } = await supabaseAdmin
      .from('student_sketch_notes')
      .select('id')
      .eq('student_id', userId)
      .eq('title', READ_TRACKER_TITLE)
      .maybeSingle();

    if (existing?.id) {
      await supabaseAdmin
        .from('student_sketch_notes')
        .update({
          content: JSON.stringify(updatedArray),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
    }
    return updatedArray;
  } catch (err) {
    console.error('Error unmarking notification in DB:', err);
    return [];
  }
}

// =========================================================================
// GET: Fetch real-time global notifications for user
// =========================================================================
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized', notifications: [], unreadCount: 0, readIds: [] }, { status: 401 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'notifications_get',
      identifier: session.id,
      maxAttempts: 120,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many notification requests', notifications: [], unreadCount: 0, readIds: [] },
        { status: 429 }
      );
    }

    const { searchParams } = new URL(req.url);
    const userId = session.id;
    const role = session.role;
    const rawStage = searchParams.get('stage');
    const stage = rawStage === 'middle' || rawStage === 'high' ? rawStage : null;
    const rawGradeNum = Number(searchParams.get('grade'));
    const grade = Number.isInteger(rawGradeNum) && rawGradeNum >= 1 && rawGradeNum <= 12 ? String(rawGradeNum) : null;

    // Load global read IDs from database
    const readIdsSet = await getUserReadNotificationIds(userId);

    const notifs: any[] = [];

    // -----------------------------------------------------------------
    // 1. STUDENT NOTIFICATIONS
    // -----------------------------------------------------------------
    if (role === 'student') {
      // 1.1 Support Ticket Replies
      try {
        const { data: tickets } = await supabaseAdmin
          .from('support_tickets')
          .select('id, ticket_number, subject, status, created_at, updated_at')
          .eq('student_id', userId)
          .order('updated_at', { ascending: false })
          .limit(20);

        if (tickets && tickets.length > 0) {
          const ticketIds = tickets.map((t: any) => t.id);
          const { data: replies } = await supabaseAdmin
            .from('ticket_messages')
            .select('id, ticket_id, sender_role, message, created_at')
            .in('ticket_id', ticketIds)
            .in('sender_role', ['teacher', 'assistant', 'super_admin'])
            .order('created_at', { ascending: false })
            .limit(25);

          if (replies && replies.length > 0) {
            replies.forEach((msg: any) => {
              const matched = tickets.find((t: any) => t.id === msg.ticket_id);
              const sender =
                msg.sender_role === 'teacher' || msg.sender_role === 'super_admin'
                  ? 'مستر / محمد رضوان'
                  : 'فريق المساعدين';
              const subjectStr = matched?.subject || 'طلب الدعم الفني';
              const ticketNum = matched?.ticket_number ? `#${matched.ticket_number}` : '';

              notifs.push({
                id: `notif_ticket_reply_${msg.id}`,
                type: 'support_reply',
                title: 'رد جديد على تذكرة الدعم 💬',
                message: `قام ${sender} بالرد على تذكرتك (${subjectStr} ${ticketNum}): "${msg.message.length > 90 ? msg.message.slice(0, 90) + '...' : msg.message}"`,
                fullMessage: `قام ${sender} بالرد على تذكرتك (${subjectStr} ${ticketNum}):\n\n"${msg.message}"\n\nيمكنك فتح التذكرة لمتابعة الحوار والرد مباشرة.`,
                timestamp: msg.created_at,
                link: `/student/support?ticketId=${msg.ticket_id}`,
                ticketId: msg.ticket_id,
                isRead: false,
                category: 'support',
                badgeLabel: 'الدعم الفني والأكاديمي',
              });
            });
          }
        }
      } catch (err) {
        console.warn('Student ticket replies fetch error:', err);
      }

      // 1.2 Lessons, Exams & Homework in Enrolled Courses
      try {
        const { data: enrollments } = await supabaseAdmin
          .from('course_enrollments')
          .select('course_id, is_active, courses(id, title)')
          .eq('student_id', userId)
          .eq('is_active', true);

        let courseIds: string[] = [];
        const courseMap = new Map<string, string>();
        if (enrollments && enrollments.length > 0) {
          enrollments.forEach((e: any) => {
            if (e.course_id) {
              courseIds.push(e.course_id);
              if (e.courses?.title) {
                courseMap.set(e.course_id, e.courses.title);
              }
            }
          });
        }

        // If no enrollments found yet, also look up published courses for their grade
        if (courseIds.length === 0 && grade) {
          const { data: gradeCourses } = await supabaseAdmin
            .from('courses')
            .select('id, title')
            .eq('grade', Number(grade))
            .eq('is_published', true)
            .limit(5);
          if (gradeCourses) {
            gradeCourses.forEach((c: any) => {
              courseIds.push(c.id);
              courseMap.set(c.id, c.title);
            });
          }
        }

        if (courseIds.length > 0) {
          const { data: items } = await supabaseAdmin
            .from('unit_items')
            .select('id, course_id, title, item_type, description, created_at')
            .in('course_id', courseIds)
            .order('created_at', { ascending: false })
            .limit(20);

          if (items) {
            items.forEach((item: any) => {
              const cTitle = courseMap.get(item.course_id) || 'الكورس التعليمي';
              if (item.item_type === 'exam' || item.item_type === 'homework') {
                const isExam = item.item_type === 'exam';
                notifs.push({
                  id: `notif_item_${item.id}`,
                  type: 'new_exam',
                  title: isExam ? 'امتحان جديد متاح الآن 📝' : 'واجب منزلي جديد 📚',
                  message: `تمت إضافة ${isExam ? 'الامتحان' : 'الواجب'} "${item.title}" في (${cTitle}).`,
                  fullMessage: `تمت إضافة ${isExam ? 'امتحان جديد' : 'واجب منزلي جديد'} بعنوان: "${item.title}" في كورس (${cTitle}).\n${item.description ? '\nالتفاصيل: ' + item.description : ''}\n\nيرجى الدخول لحله في الموعد المحدد لتحقيق أفضل الدرجات.`,
                  timestamp: item.created_at,
                  link: `/student/study/${item.course_id}?itemId=${item.id}`,
                  courseId: item.course_id,
                  itemId: item.id,
                  isRead: false,
                  category: 'academic',
                  badgeLabel: isExam ? 'امتحان' : 'واجب',
                });
              } else if (item.item_type === 'video') {
                notifs.push({
                  id: `notif_item_vid_${item.id}`,
                  type: 'new_video',
                  title: 'محاضرة وشرح جديد متاح 🎬',
                  message: `تم رفع شرح جديد: "${item.title}" في (${cTitle}).`,
                  fullMessage: `تم رفع فيديو ومحاضرة تعليمية جديدة بعنوان: "${item.title}" في كورس (${cTitle}).\n${item.description ? '\nملاحظات: ' + item.description : ''}\n\nالمحاضرة جاهزة للمشاهدة الآن بجودة عالية وحماية كاملة.`,
                  timestamp: item.created_at,
                  link: `/watch/${item.course_id}/${item.id}`,
                  courseId: item.course_id,
                  itemId: item.id,
                  isRead: false,
                  category: 'academic',
                  badgeLabel: 'شرح جديد',
                });
              } else if (item.item_type === 'concept_sheet' || item.item_type === 'summary_pdf') {
                notifs.push({
                  id: `notif_item_mat_${item.id}`,
                  type: 'new_material',
                  title: 'ملخص ومذكرة جديدة للتحميل 📄',
                  message: `تمت إضافة مذكرة جديدة: "${item.title}" في (${cTitle}).`,
                  fullMessage: `تمت إضافة ملف ومذكرة جديدة بعنوان: "${item.title}" في كورس (${cTitle}).\n${item.description ? '\nملاحظات: ' + item.description : ''}\n\nقم بتحميلها ودراستها فوراً.`,
                  timestamp: item.created_at,
                  link: `/student/study/${item.course_id}?itemId=${item.id}`,
                  courseId: item.course_id,
                  itemId: item.id,
                  isRead: false,
                  category: 'academic',
                  badgeLabel: 'مذكرة جديدة',
                });
              }
            });
          }
        }
      } catch (err) {
        console.warn('Student course items fetch error:', err);
      }

      // 1.3 Announcements from Announcements Table
      try {
        const { data: annList } = await supabaseAdmin
          .from('announcements')
          .select('id, title, content, created_at, target_stage, target_grade')
          .eq('is_published', true)
          .order('created_at', { ascending: false })
          .limit(10);

        if (annList) {
          annList.forEach((a: any) => {
            const matchStage = !a.target_stage || a.target_stage === stage;
            const matchGrade = !a.target_grade || String(a.target_grade) === String(grade);
            if (matchStage && matchGrade) {
              notifs.push({
                id: `notif_ann_${a.id}`,
                type: 'announcement',
                title: 'إعلان وتوجيهات دراسية هامة 📢',
                message: `${a.title}: ${a.content.length > 80 ? a.content.slice(0, 80) + '...' : a.content}`,
                fullMessage: `إعلان عام من مستر محمد رضوان:\n\n${a.title}\n\n${a.content}`,
                timestamp: a.created_at,
                link: '/student',
                isRead: false,
                category: 'academic',
                badgeLabel: 'إعلان هام',
              });
            }
          });
        }
      } catch (err) {
        console.warn('Student announcements fetch error:', err);
      }

      // 1.4 Student Course Enrollment Confirmations
      try {
        const { data: myEnrolls } = await supabaseAdmin
          .from('course_enrollments')
          .select('id, course_id, payment_method, enrolled_at, created_at, courses(title)')
          .eq('student_id', userId)
          .order('enrolled_at', { ascending: false })
          .limit(5);

        if (myEnrolls) {
          myEnrolls.forEach((e: any) => {
            const cObj = Array.isArray(e.courses) ? e.courses[0] : e.courses;
            const cTitle = cObj?.title || 'المقرر';
            notifs.push({
              id: `notif_my_enroll_${e.id}`,
              type: 'course_enrollment',
              title: 'تم تفعيل اشتراكك في الكورس بنجاح 🎓',
              message: `تم تفعيل اشتراكك في (${cTitle}). يمكنك متابعة الدروس الآن.`,
              fullMessage: `تم تأكيد اشتراكك في كورس (${cTitle}) بنجاح!\n\nيمكنك الآن فتح كل الدروس والاختبارات وحل الواجبات. نتمنى لك دوام التفوق والنجاح مع مستر محمد رضوان.`,
              timestamp: e.enrolled_at || e.created_at || new Date().toISOString(),
              link: `/student/study/${e.course_id}`,
              courseId: e.course_id,
              isRead: false,
              category: 'course',
              badgeLabel: 'اشتراك مؤكد',
            });
          });
        }
      } catch (err) {
        console.warn('Student myEnrolls fetch error:', err);
      }

      // 1.3 Announcements & Broadcast Messages
      try {
        const { data: msgs } = await supabaseAdmin
          .from('student_messages')
          .select('id, title, content, is_broadcast, created_at')
          .or(`is_broadcast.eq.true,recipient_student_id.eq.${userId}`)
          .order('created_at', { ascending: false })
          .limit(15);

        if (msgs) {
          msgs.forEach((m: any) => {
            notifs.push({
              id: `notif_msg_${m.id}`,
              type: 'student_message',
              title: m.is_broadcast ? 'تنبيه عام لجميع الطلاب 📢' : 'رسالة خاصة من الإدارة ✉️',
              message: `${m.title}: ${m.content.length > 80 ? m.content.slice(0, 80) + '...' : m.content}`,
              fullMessage: `عنوان الرسالة: ${m.title}\n\n${m.content}`,
              timestamp: m.created_at,
              link: '/student/messages',
              isRead: false,
              category: 'message',
              badgeLabel: m.is_broadcast ? 'تنبيه عام' : 'رسالة خاصة',
            });
          });
        }
      } catch (err) {
        console.warn('Student messages fetch error:', err);
      }
    }

    // -----------------------------------------------------------------
    // 2. TEACHER (SUPER ADMIN) NOTIFICATIONS
    // -----------------------------------------------------------------
    else if (role === 'teacher' || role === 'super_admin') {
      // 2.1 Support Tickets (Academic & Technical)
      try {
        const { data: tickets } = await supabaseAdmin
          .from('support_tickets')
          .select(`
            id,
            ticket_number,
            student_id,
            subject,
            description,
            ticket_type,
            status,
            created_at,
            student:profiles!support_tickets_student_id_fkey(full_name, phone)
          `)
          .order('created_at', { ascending: false })
          .limit(30);

        if (tickets && tickets.length > 0) {
          tickets.forEach((t: any) => {
            const sType = t.ticket_type === 'academic' ? 'أكاديمي' : 'فني';
            const sObj = Array.isArray(t.student) ? t.student[0] : t.student;
            const sName = sObj?.full_name || 'طالب';
            const sPhone = sObj?.phone ? `(${sObj.phone})` : '';

            notifs.push({
              id: `notif_teacher_ticket_${t.id}`,
              type: 'support_ticket_new',
              title: `تذكرة استفسار (${sType}) #${t.ticket_number} 🎫`,
              message: `من الطالب ${sName}: "${t.subject}"`,
              fullMessage: `تذكرة جديدة من الطالب: ${sName} ${sPhone}\nرقم التذكرة: #${t.ticket_number}\nالنوع: ${sType}\nالموضوع: ${t.subject}\n\nنص التذكرة:\n${t.description}`,
              timestamp: t.created_at,
              link: `/teacher/support?ticketId=${t.id}`,
              ticketId: t.id,
              isRead: false,
              category: 'support',
              badgeLabel: sType,
            });
          });
        }
      } catch (err) {
        console.warn('Teacher tickets fetch error:', err);
      }

      // 2.2 Pending Student Reviews
      try {
        const { data: pendings } = await supabaseAdmin
          .from('profiles')
          .select('id, full_name, phone, parent_phone, stage, grade, created_at')
          .eq('role', 'student')
          .eq('status', 'pending_review')
          .order('created_at', { ascending: false })
          .limit(25);

        if (pendings && pendings.length > 0) {
          pendings.forEach((p: any) => {
            const gradeStr = p.grade ? `الصف ${p.grade} ثانوي` : '';
            notifs.push({
              id: `notif_teacher_pending_${p.id}`,
              type: 'new_student_pending',
              title: 'طالب جديد بانتظار المراجعة والاعتماد ⏳',
              message: `سجل الطالب "${p.full_name}" (${gradeStr}) - هاتف: ${p.phone}.`,
              fullMessage: `بيانات الطالب الجديد بانتظار الموافقة:\n\n• الاسم: ${p.full_name}\n• المرحلة: ${p.stage || 'الثانوية'} - ${gradeStr}\n• هاتف الطالب: ${p.phone}\n• هاتف ولي الأمر: ${p.parent_phone || 'غير مسجل'}\n• وقت التسجيل: ${new Date(p.created_at).toLocaleString('ar-EG')}`,
              timestamp: p.created_at,
              link: '/teacher/students?tab=pending',
              isRead: false,
              category: 'admin',
              badgeLabel: 'تسجيل جديد',
            });
          });
        }
      } catch (err) {
        console.warn('Teacher pendings fetch error:', err);
      }

      // 2.3 Student Replies in Support Chats
      try {
        const { data: studentReplies } = await supabaseAdmin
          .from('ticket_messages')
          .select(`
            id,
            ticket_id,
            message,
            created_at,
            support_tickets(id, ticket_number, subject, student:profiles!support_tickets_student_id_fkey(full_name, phone))
          `)
          .eq('sender_role', 'student')
          .order('created_at', { ascending: false })
          .limit(20);

        if (studentReplies) {
          studentReplies.forEach((r: any) => {
            const ticket = Array.isArray(r.support_tickets) ? r.support_tickets[0] : r.support_tickets;
            if (ticket) {
              const studentObj = Array.isArray(ticket.student) ? ticket.student[0] : ticket.student;
              const sName = studentObj?.full_name || 'الطالب';
              notifs.push({
                id: `notif_teacher_reply_${r.id}`,
                type: 'support_reply',
                title: `رد جديد من ${sName} في التذكرة #${ticket.ticket_number} 💬`,
                message: `أرسل رداً: "${r.message.length > 80 ? r.message.slice(0, 80) + '...' : r.message}"`,
                fullMessage: `أرسل الطالب ${sName} رداً في التذكرة #${ticket.ticket_number} ("${ticket.subject}"):\n\n"${r.message}"`,
                timestamp: r.created_at,
                link: `/teacher/support?ticketId=${ticket.id}`,
                ticketId: ticket.id,
                isRead: false,
                category: 'support',
                badgeLabel: 'محادثة نشطة',
              });
            }
          });
        }
      } catch (err) {
        console.warn('Teacher student replies fetch error:', err);
      }

      // 2.4 Recent Course Enrollments / Code Redemptions
      try {
        const { data: enrollments } = await supabaseAdmin
          .from('course_enrollments')
          .select(`
            id,
            payment_method,
            created_at,
            enrolled_at,
            student:profiles!course_enrollments_student_id_fkey(full_name, phone),
            courses(title)
          `)
          .order('enrolled_at', { ascending: false })
          .limit(15);

        if (enrollments) {
          enrollments.forEach((e: any) => {
            const sObj = Array.isArray(e.student) ? e.student[0] : e.student;
            const cObj = Array.isArray(e.courses) ? e.courses[0] : e.courses;
            const sName = sObj?.full_name || 'طالب';
            const cTitle = cObj?.title || 'كورس';
            const method = e.payment_method === 'activation_code' ? 'بكود تفعيل' : e.payment_method;

            notifs.push({
              id: `notif_teacher_enroll_${e.id}`,
              type: 'course_enrollment',
              title: 'اشتراك جديد في كورس 🎓',
              message: `قام الطالب "${sName}" بالاشتراك في (${cTitle}) [${method}].`,
              fullMessage: `تفاصيل الاشتراك الجديد:\n• الطالب: ${sName}\n• الهاتف: ${sObj?.phone || '-'}\n• الكورس: ${cTitle}\n• وسيلة الدفع / التفعيل: ${method}\n• التاريخ: ${new Date(e.enrolled_at || e.created_at).toLocaleString('ar-EG')}`,
              timestamp: e.enrolled_at || e.created_at || new Date().toISOString(),
              link: '/teacher/students',
              isRead: false,
              category: 'course',
              badgeLabel: 'اشتراك كورس',
            });
          });
        }
      } catch (err) {
        console.warn('Teacher enrollments fetch error:', err);
      }

      // 2.5 Exam & Quiz Submissions by Students
      try {
        const { data: submissions } = await supabaseAdmin
          .from('student_item_progress')
          .select(`
            id,
            completed_at,
            updated_at,
            highest_score,
            last_score,
            status,
            student:profiles!student_item_progress_student_id_fkey(full_name, phone),
            courses(title),
            unit_items(title, item_type)
          `)
          .not('completed_at', 'is', null)
          .order('completed_at', { ascending: false })
          .limit(15);

        if (submissions) {
          submissions.forEach((sub: any) => {
            const sObj = Array.isArray(sub.student) ? sub.student[0] : sub.student;
            const cObj = Array.isArray(sub.courses) ? sub.courses[0] : sub.courses;
            const itemObj = Array.isArray(sub.unit_items) ? sub.unit_items[0] : sub.unit_items;
            const sName = sObj?.full_name || 'طالب';
            const cTitle = cObj?.title || 'كورس';
            const itemTitle = itemObj?.title || 'امتحان';
            const scoreStr = sub.last_score !== null && sub.last_score !== undefined ? `${sub.last_score}%` : 'مكتمل';

            notifs.push({
              id: `notif_teacher_sub_${sub.id}`,
              type: 'exam_submission',
              title: 'تسليم وحل امتحان جديد 📝',
              message: `قام الطالب "${sName}" بتسليم (${itemTitle}) في (${cTitle}) - النتيجة: ${scoreStr}.`,
              fullMessage: `تفاصيل تسليم الامتحان:\n• الطالب: ${sName} (${sObj?.phone || '-'})\n• الكورس: ${cTitle}\n• اسم الاختبار: ${itemTitle}\n• الدرجة والنتيجة: ${scoreStr}\n• تاريخ الإتمام: ${new Date(sub.completed_at || sub.updated_at).toLocaleString('ar-EG')}`,
              timestamp: sub.completed_at || sub.updated_at,
              link: '/teacher/students',
              isRead: false,
              category: 'academic',
              badgeLabel: 'تسليم امتحان',
            });
          });
        }
      } catch (err) {
        console.warn('Teacher submissions fetch error:', err);
      }

      // 2.6 Verified High-Signal Security Alerts & Confirmed Real-Device Bans (No bot/unban noise!)
      try {
        const { data: secAlerts } = await supabaseAdmin
          .from('banned_devices')
          .select('id, device_fingerprint, reason, banned_at, created_at, banned_phone')
          .not('device_fingerprint', 'like', 'SN-SEC-%')
          .order('created_at', { ascending: false })
          .limit(6);

        const notifiedBannedFingerprints = new Set<string>();

        if (secAlerts) {
          secAlerts.forEach((b: any) => {
            const fp = String(b.device_fingerprint || '');
            const reasonStr = String(b.reason || '');
            if (fp.startsWith('SN-SEC-') || reasonStr.includes('بوت خارجي') || reasonStr.includes('مسار فخ أمني')) {
              return;
            }
            if (fp) notifiedBannedFingerprints.add(fp);
            const ts = b.banned_at || b.created_at || new Date().toISOString();
            notifs.push({
              id: `notif_sec_${b.id}`,
              type: 'security_alert',
              title: 'تنبيه أمني: حظر جهاز مخالف 🛡️',
              message: `الجهاز (${fp || b.banned_phone || 'غير محدد'}) — ${reasonStr || 'مخالفة أمنية جسيمة'}`,
              fullMessage: `تم حظر جهاز مخالف لحماية المنصة:\n• المعرف / السيريال: ${fp || 'غير محدد'}\n• الهاتف المرتبط: ${b.banned_phone || 'غير مسجل'}\n• السبب: ${reasonStr || 'نشاط اختراق أو سحب بيانات غير مشروع'}\n• التاريخ: ${new Date(ts).toLocaleString('ar-EG')}`,
              timestamp: ts,
              link: '/teacher/security',
              isRead: false,
              category: 'admin',
              badgeLabel: 'أمن وحماية',
            });
          });
        }

        // 2.6b High-precision intrusion alerts ONLY (skip rate limits, unban actions, and scanner noise)
        const sinceIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
        const HIGH_SIGNAL_ALERT_TYPES = new Set([
          'AUTO_DEVICE_HARDWARE_BAN',
          'INTRUSION_PRIVILEGE_ESCALATION_ATTEMPT',
          'INTRUSION_EXAM_ANTI_ORACLE_CHEAT',
          'INTRUSION_DATA_EXFILTRATION_TRAP',
          'INTRUSION_CROSS_USER_TOKEN_THEFT',
          'EXAM_ANOMALY_FAST_SUBMIT',
        ]);

        const { data: intrusionAlerts } = await supabaseAdmin
          .from('audit_logs')
          .select('id, actor_name, action_type, ip_address, details, created_at')
          .eq('target_entity', 'security_alert')
          .gte('created_at', sinceIso)
          .order('created_at', { ascending: false })
          .limit(20);

        if (intrusionAlerts && intrusionAlerts.length > 0) {
          intrusionAlerts.forEach((al: any) => {
            if (!HIGH_SIGNAL_ALERT_TYPES.has(String(al.action_type || ''))) return;
            const d = al.details || {};
            if (d.isExternalScanner) return;
            const serial = typeof d.serial === 'string' ? d.serial : '';
            if (serial.startsWith('SN-SEC-')) return;
            // Avoid double notification if already shown in active banned_devices above
            if (al.action_type === 'AUTO_DEVICE_HARDWARE_BAN' && serial && notifiedBannedFingerprints.has(serial)) {
              return;
            }
            const alertTitle = d.title || 'تم صد محاولة غير مشروعة على المنصة';
            notifs.push({
              id: `notif_audit_sec_${al.id}`,
              type: 'security_alert',
              title: `🛡️ تنبيه أمني: ${alertTitle}`,
              message: `المصدر: ${al.actor_name || 'جهاز محظور'} (IP: ${al.ip_address || 'غير محدد'})`,
              fullMessage: `تم رصد وإيقاف نشاط غير مشروع بواسطة طبقات الحماية:\n• التنبيه: ${alertTitle}\n• المصدر / الحساب: ${al.actor_name || 'مستخدم'}\n• عنوان IP: ${al.ip_address || 'غير محدد'}\n• نوع الإجراء: ${al.action_type}\n• التوقيت: ${new Date(al.created_at).toLocaleString('ar-EG')}`,
              timestamp: al.created_at,
              link: '/teacher/security',
              isRead: false,
              category: 'admin',
              badgeLabel: 'إنذار أمني',
            });
          });
        }
      } catch (err) {
        console.warn('Teacher secAlerts fetch error:', err);
      }

      // 2.7 Pending Student Password Reset Requests (Teacher-only exclusive authorization)
      try {
        const { data: resetLogs } = await supabaseAdmin
          .from('audit_logs')
          .select('id, actor_name, target_id, details, created_at')
          .eq('target_entity', 'password_reset')
          .order('created_at', { ascending: false })
          .limit(30);

        if (resetLogs && resetLogs.length > 0) {
          resetLogs
            .filter((r: any) => r.details?.status === 'pending')
            .forEach((r: any) => {
              const d = r.details || {};
              const sName = d.studentName || r.actor_name || 'طالب';
              const sEmail = d.studentEmail || '';
              const sPhone = d.studentPhone || '';
              notifs.push({
                id: `notif_teacher_pwd_reset_${r.id}`,
                type: 'password_reset_request',
                title: `طلب استعادة كلمة مرور من ${sName} 🔐`,
                message: `يطلب الطالب السماح له بإنشاء كلمة مرور جديدة (${sEmail || sPhone}).`,
                fullMessage: `طلب استعادة كلمة مرور (نظام التشفير الآمن):\n\n• اسم الطالب: ${sName}\n• البريد الإلكتروني: ${sEmail}\n• رقم الهاتف: ${sPhone}\n• الجهاز: ${d.deviceMatch ? 'مطابق للجهاز المسجل الموثوق ✓' : 'جهاز جديد / غير متطابق'}\n\nاضغط أدناه للانتقال إلى تبويب طلبات استعادة كلمة المرور ومنح الصلاحية.`,
                timestamp: d.requestedAt || r.created_at,
                link: '/teacher/students?tab=password_resets',
                isRead: false,
                category: 'admin',
                badgeLabel: 'استعادة كلمة مرور',
              });
            });
        }
      } catch (err) {
        console.warn('Teacher password reset requests fetch error:', err);
      }
    }

    // -----------------------------------------------------------------
    // 3. ASSISTANT NOTIFICATIONS
    // -----------------------------------------------------------------
    else if (role === 'assistant') {
      try {
        let tQuery = supabaseAdmin
          .from('support_tickets')
          .select(`
            id,
            ticket_number,
            student_id,
            course_id,
            subject,
            description,
            ticket_type,
            status,
            created_at,
            assigned_to_assistant_id,
            student:profiles!support_tickets_student_id_fkey(full_name, phone)
          `)
          .order('created_at', { ascending: false })
          .limit(30);

        if (userId && isValidUuid(userId)) {
          tQuery = tQuery.or(`assigned_to_assistant_id.eq.${userId},assigned_to_assistant_id.is.null`);
        }

        const { data: tickets } = await tQuery;

        if (tickets) {
          tickets
            .filter((t: any) => canAssistantSeeSupportTicket(session, t))
            .forEach((t: any) => {
              const sType = t.ticket_type === 'academic' ? 'أكاديمي' : 'فني';
              const sObj = Array.isArray(t.student) ? t.student[0] : t.student;
              const sName = sObj?.full_name || 'طالب';
              const isMine = t.assigned_to_assistant_id === userId;

              notifs.push({
                id: `notif_asst_ticket_${t.id}`,
                type: 'support_ticket_new',
                title: isMine ? `تذكرة مكلف بها (${sType}) #${t.ticket_number} 🎫` : `تذكرة دعم جديدة (${sType}) #${t.ticket_number} 🎫`,
                message: `استفسار من ${sName}: "${t.subject}"`,
                fullMessage: `تذكرة استفسار من الطالب: ${sName}\nرقم التذكرة: #${t.ticket_number}\nالنوع: ${sType}\nالحالة: ${t.status}\nالموضوع: ${t.subject}\n\nالوصف:\n${t.description}`,
                timestamp: t.created_at,
                link: `/assistant/support?ticketId=${t.id}`,
                ticketId: t.id,
                isRead: false,
                category: 'support',
                badgeLabel: isMine ? 'مكلف بها' : sType,
              });
            });
        }
      } catch (err) {
        console.warn('Assistant tickets fetch error:', err);
      }

      // 3.2 Student Replies in Support Chats for Assistant
      try {
        const { data: asstReplies } = await supabaseAdmin
          .from('ticket_messages')
          .select(`
            id,
            ticket_id,
            message,
            created_at,
            support_tickets(id, ticket_number, subject, ticket_type, course_id, assigned_to_assistant_id, student:profiles!support_tickets_student_id_fkey(full_name, phone))
          `)
          .eq('sender_role', 'student')
          .order('created_at', { ascending: false })
          .limit(20);

        if (asstReplies) {
          asstReplies.forEach((r: any) => {
            const ticket = Array.isArray(r.support_tickets) ? r.support_tickets[0] : r.support_tickets;
            if (ticket && canAssistantSeeSupportTicket(session, ticket)) {
              const studentObj = Array.isArray(ticket.student) ? ticket.student[0] : ticket.student;
              const sName = studentObj?.full_name || 'الطالب';
              notifs.push({
                id: `notif_asst_reply_${r.id}`,
                type: 'support_reply',
                title: `رد جديد من ${sName} في التذكرة #${ticket.ticket_number} 💬`,
                message: `أرسل رداً: "${r.message.length > 80 ? r.message.slice(0, 80) + '...' : r.message}"`,
                fullMessage: `أرسل الطالب ${sName} رداً في التذكرة #${ticket.ticket_number} ("${ticket.subject}"):\n\n"${r.message}"`,
                timestamp: r.created_at,
                link: `/assistant/support?ticketId=${ticket.id}`,
                ticketId: ticket.id,
                isRead: false,
                category: 'support',
                badgeLabel: 'رد طالب',
              });
            }
          });
        }
      } catch (err) {
        console.warn('Assistant student replies fetch error:', err);
      }

      // 3.3 Pending Student Reviews (only if assistant has approval or student list permission)
      if (
        hasAssistantStudentPerm(session, 'canApproveRegistrations') ||
        hasAssistantStudentPerm(session, 'canManageStudents')
      ) {
        try {
          const { data: pendings } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, phone, grade, created_at')
            .eq('role', 'student')
            .eq('status', 'pending_review')
            .order('created_at', { ascending: false })
            .limit(15);

          if (pendings) {
            pendings.forEach((p: any) => {
              notifs.push({
                id: `notif_asst_pending_${p.id}`,
                type: 'new_student_pending',
                title: 'طالب بانتظار المراجعة والاعتماد ⏳',
                message: `سجل الطالب "${p.full_name}" - هاتف: ${p.phone}.`,
                fullMessage: `طالب جديد ينتظر المراجعة والاعتماد:\n• الاسم: ${p.full_name}\n• الهاتف: ${p.phone}\n• الصف: ${p.grade ? p.grade + ' ثانوي' : '-'}\n• وقت التسجيل: ${new Date(p.created_at).toLocaleString('ar-EG')}`,
                timestamp: p.created_at,
                link: '/assistant/students',
                isRead: false,
                category: 'admin',
                badgeLabel: 'تسجيل جديد',
              });
            });
          }
        } catch (err) {
          console.warn('Assistant pendings fetch error:', err);
        }
      }
    }

    // Sort chronologically descending
    const sorted = notifs.sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
    );

    // Deduplicate and apply global database read status
    const seen = new Set<string>();
    const deduplicated = sorted.filter((n) => {
      if (seen.has(n.id)) return false;
      seen.add(n.id);
      return true;
    });

    const finalNotifications = deduplicated.map((item) => ({
      ...item,
      isRead: readIdsSet.has(item.id),
    }));

    const unreadCount = finalNotifications.filter((n) => !n.isRead).length;

    return NextResponse.json({
      success: true,
      notifications: finalNotifications.slice(0, 60),
      unreadCount,
      readIds: Array.from(readIdsSet),
    });
  } catch (err: any) {
    console.error('API /api/notifications GET fatal error:', err);
    return NextResponse.json(
      { success: false, error: err?.message, notifications: [], unreadCount: 0, readIds: [] },
      { status: 500 }
    );
  }
}

// =========================================================================
// POST: Save read status globally in database across all devices
// =========================================================================
export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }

    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const postRl = await checkAndConsumeRateLimit({
      scope: 'notifications_post',
      identifier: session.id,
      maxAttempts: 60,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!postRl.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429 });
    }

    const body = await req.json();
    const { action, notifId, notifIds } = body || {};
    const userId = session.id;

    const cleanNotifId =
      typeof notifId === 'string' && notifId.trim().length > 0 && notifId.trim().length <= 140
        ? notifId.trim()
        : '';

    if (action === 'mark_read' && cleanNotifId) {
      const updated = await saveUserReadNotificationIds(userId, [cleanNotifId]);
      return NextResponse.json({ success: true, action: 'mark_read', readIds: updated });
    }

    if (action === 'mark_all_read' && Array.isArray(notifIds)) {
      const safeIds = notifIds
        .slice(0, 200)
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0 && id.trim().length <= 140)
        .map((id) => id.trim());
      const updated = await saveUserReadNotificationIds(userId, safeIds);
      return NextResponse.json({ success: true, action: 'mark_all_read', readIds: updated });
    }

    if (action === 'mark_unread' && cleanNotifId) {
      const updated = await markNotificationUnreadInDb(userId, cleanNotifId);
      return NextResponse.json({ success: true, action: 'mark_unread', readIds: updated });
    }

    return NextResponse.json({ success: false, error: 'Invalid action specified' }, { status: 400 });
  } catch (err: any) {
    console.error('API /api/notifications POST fatal error:', err);
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}
