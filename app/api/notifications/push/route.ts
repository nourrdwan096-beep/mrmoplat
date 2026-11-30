import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '@/lib/serverAuth';
import {
  getPublicVapidKey,
  getUserPushSubscriptionCount,
  isValidPushSubscription,
  removeUserPushSubscription,
  saveUserPushSubscription,
  sendPushToUsers,
} from '@/lib/webPushServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const publicKey = await getPublicVapidKey();
    return NextResponse.json({
      success: true,
      publicKey,
      configured: Boolean(publicKey),
    });
  } catch (err: any) {
    console.error('GET /api/notifications/push error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to resolve push configuration' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    if (action === 'status') {
      const count = await getUserPushSubscriptionCount(session.id);
      return NextResponse.json({
        success: true,
        subscribedCount: count,
        isSubscribed: count > 0,
      });
    }

    if (action === 'subscribe') {
      const subscription = body?.subscription;
      if (!isValidPushSubscription(subscription)) {
        return NextResponse.json(
          { success: false, error: 'Invalid PushSubscription payload' },
          { status: 400 }
        );
      }

      const ok = await saveUserPushSubscription({
        userId: session.id,
        role: session.role,
        subscription,
        platform: typeof body?.platform === 'string' ? body.platform : 'web',
        userAgent: req.headers.get('user-agent') || '',
      });

      if (!ok) {
        return NextResponse.json(
          { success: false, error: 'Failed to store subscription' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        message: 'تم ربط الجهاز باستقبال إشعارات الخلفية بنجاح',
      });
    }

    if (action === 'unsubscribe') {
      const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : undefined;
      await removeUserPushSubscription(session.id, endpoint);
      return NextResponse.json({ success: true });
    }

    if (action === 'test') {
      const result = await sendPushToUsers([session.id], {
        title: 'اختبار إشعارات الخلفية • منصة مستر محمد رضوان 🔔',
        body: 'رائع! جهازك الآن يستقبل التنبيهات الفورية من السيرفر حتى لو كان المتصفح مغلقاً.',
        url:
          session.role === 'teacher' || session.role === 'super_admin'
            ? '/teacher'
            : session.role === 'assistant'
            ? '/assistant'
            : '/student',
        tag: `test_push_${Date.now()}`,
      });

      return NextResponse.json({
        success: true,
        sent: result.sent,
        removed: result.removed,
      });
    }

    return NextResponse.json(
      { success: false, error: 'Unsupported action' },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('POST /api/notifications/push error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Push action failed' },
      { status: 500 }
    );
  }
}
