import { NextRequest, NextResponse } from 'next/server';
import { requireStaffSession, verifySameOriginRequest } from '@/lib/serverAuth';
import { sendPushToFilteredStudents, sendPushToUsers } from '@/lib/webPushServer';
import { isValidUuid } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }

    const staff = await requireStaffSession();
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    if (!staff.isTeacher && !staff.assistantMatrix?.canSendMessages) {
      return NextResponse.json(
        { success: false, error: 'غير مصرح للمساعد بإرسال تنبيهات جماعية أو رسائل للطلاب' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { recipientStudentId, isBroadcast, title, content } = body || {};

    const cleanTitle = (title || 'رسالة جديدة من المنصة 💬').toString().trim().slice(0, 120);
    const cleanBody = (content || 'توجد رسالة جديدة في صندوق رسائلك.').toString().trim().slice(0, 180);

    if (isBroadcast) {
      const result = await sendPushToFilteredStudents(
        {},
        {
          title: `📢 ${cleanTitle}`,
          body: cleanBody,
          url: '/student/messages',
          tag: `msg_broadcast_${Date.now()}`,
        }
      );
      return NextResponse.json({ success: true, ...result });
    }

    if (recipientStudentId !== undefined && recipientStudentId !== null && recipientStudentId !== '') {
      if (typeof recipientStudentId !== 'string' || !isValidUuid(recipientStudentId)) {
        return NextResponse.json({ success: false, error: 'معرف الطالب غير صالح' }, { status: 400 });
      }
      const result = await sendPushToUsers([recipientStudentId], {
        title: `📩 ${cleanTitle}`,
        body: cleanBody,
        url: '/student/messages',
        tag: `msg_direct_${recipientStudentId}_${Date.now()}`,
      });
      return NextResponse.json({ success: true, ...result });
    }

    return NextResponse.json({ success: true, sent: 0 });
  } catch (err: any) {
    console.warn('POST /api/notifications/broadcast-push warning:', err?.message);
    return NextResponse.json({ success: false, error: 'Push dispatch failed' }, { status: 500 });
  }
}
