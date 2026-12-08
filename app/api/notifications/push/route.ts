import { NextRequest, NextResponse } from 'next/server';
import { getServerSession, verifySameOriginRequest } from '@/lib/serverAuth';
import { verifyPendingPushBindToken } from '@/lib/sessionCrypto';
import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  getPublicVapidKey,
  isEndpointRegisteredForUser,
  isValidPushSubscription,
  removeUserPushSubscription,
  saveUserPushSubscription,
  sendPushToUsers,
} from '@/lib/webPushServer';
import { checkAndConsumeRateLimit, getClientIpAddress } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function resolvePushPrincipal(body: any): Promise<{
  userId: string;
  role: 'student' | 'teacher' | 'assistant' | 'super_admin';
  isPendingStudent: boolean;
} | null> {
  const session = await getServerSession();
  if (session) {
    return {
      userId: session.id,
      role: session.role,
      isPendingStudent: session.status === 'pending_review',
    };
  }

  const rawPendingToken = typeof body?.pendingPushToken === 'string' ? body.pendingPushToken.trim() : '';
  if (!rawPendingToken) return null;

  const tokenPayload = await verifyPendingPushBindToken(rawPendingToken);
  if (!tokenPayload?.studentId) return null;

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, role, status')
    .eq('id', tokenPayload.studentId)
    .maybeSingle();

  if (!profile || profile.status === 'banned' || profile.status === 'rejected') {
    return null;
  }

  return {
    userId: profile.id,
    role: 'student',
    isPendingStudent: profile.status === 'pending_review',
  };
}

export async function GET(req: NextRequest) {
  try {
    const ip = await getClientIpAddress(req);
    const getRl = await checkAndConsumeRateLimit({
      scope: 'push_config_get',
      identifier: ip,
      maxAttempts: 60,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!getRl.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429 });
    }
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
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const ip = await getClientIpAddress(req);
    const ipRl = await checkAndConsumeRateLimit({
      scope: 'push_post_ip',
      identifier: ip,
      maxAttempts: 40,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!ipRl.allowed) {
      return NextResponse.json({ success: false, error: 'Too many push requests' }, { status: 429 });
    }

    const principal = await resolvePushPrincipal(body);

    if (!principal) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const action = body?.action;

    const userRl = await checkAndConsumeRateLimit({
      scope: action === 'test' ? 'push_test_user' : 'push_action_user',
      identifier: principal.userId,
      maxAttempts: action === 'test' ? 6 : 25,
      windowMs: 10 * 60 * 1000,
      req,
    });
    if (!userRl.allowed) {
      return NextResponse.json(
        { success: false, error: 'تم تجاوز الحد المسموح لطلبات الإشعارات، يرجى المحاولة لاحقاً.' },
        { status: 429 }
      );
    }

    if (action === 'status') {
      const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : undefined;
      const { count, endpointRegistered } = await isEndpointRegisteredForUser(
        principal.userId,
        endpoint
      );
      return NextResponse.json({
        success: true,
        subscribedCount: count,
        isSubscribed: count > 0,
        endpointRegistered,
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
        userId: principal.userId,
        role: principal.role,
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
      await removeUserPushSubscription(principal.userId, endpoint);
      return NextResponse.json({ success: true });
    }

    if (action === 'test') {
      const result = await sendPushToUsers([principal.userId], {
        title: principal.isPendingStudent
          ? 'تم تفعيل إشعارات القبول بنجاح 🔔'
          : 'اختبار إشعارات الخلفية • منصة مستر محمد رضوان 🔔',
        body: principal.isPendingStudent
          ? 'ممتاز! سيصلك إشعار فوري على جهازك فور اعتماد وقبول حسابك من مستر محمد رضوان حتى لو كان التطبيق مغلقاً.'
          : 'رائع! جهازك الآن يستقبل التنبيهات الفورية من السيرفر حتى لو كان المتصفح أو التطبيق مغلقاً.',
        url: principal.isPendingStudent
          ? '/login'
          : principal.role === 'teacher' || principal.role === 'super_admin'
          ? '/teacher'
          : principal.role === 'assistant'
          ? '/assistant'
          : '/student',
        tag: `test_push_${Date.now()}`,
        requireInteraction: principal.isPendingStudent,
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
