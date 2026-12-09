import { NextRequest, NextResponse } from 'next/server';
import { getServerSession, buildHardwareBanCookieOpts, clearServerSessionCookie } from '@/lib/serverAuth';
import { DEVICE_BAN_COOKIE_NAME, signDeviceBanPayload } from '@/lib/sessionCrypto';
import { recordIntrusionSignal, sanitizePlainText } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function handleTrap(req: NextRequest) {
  const session = await getServerSession();

  // Never ban authenticated Teacher or Assistants
  if (session?.isStaff || session?.isTeacher) {
    return NextResponse.json({ ok: false, message: 'Restricted internal path.' }, { status: 403 });
  }

  let body: any = {};
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      body = await req.json().catch(() => ({}));
    }
  } catch {}

  const device = {
    primaryFingerprint: sanitizePlainText(body?.primaryFingerprint || req.headers.get('x-device-fp'), 140),
    hardwareSignature: sanitizePlainText(body?.hardwareSignature, 140),
    deviceSerial: sanitizePlainText(body?.deviceSerial, 100),
    hardwareCoreId: sanitizePlainText(body?.hardwareCoreId, 100),
  };

  const targetPath = sanitizePlainText(
    req.nextUrl.searchParams.get('target') || req.nextUrl.pathname,
    120
  );
  const rawUa = sanitizePlainText(req.headers.get('user-agent') || '', 120);
  const hasRealDeviceOrUser = Boolean(
    session?.id || device.primaryFingerprint || device.deviceSerial || device.hardwareSignature
  );

  // Anonymous internet vulnerability bots probing /.env or /wp-login.php are silently blocked (HTTP 403)
  // without polluting banned_devices or bombarding the Teacher with useless alerts!
  if (!hasRealDeviceOrUser) {
    return NextResponse.json(
      {
        success: false,
        banned: false,
        code: 'RESTRICTED_PATH',
        message: 'Forbidden',
      },
      { status: 403 }
    );
  }

  const detailedReason = session?.id
    ? `محاولة استغلال أو سحب بيانات غير مشروعة من (${session.fullName}) على المسار (${targetPath})`
    : `رصد جهاز يحاول الوصول إلى مسار إداري أو تسريب بيانات (${targetPath})`;

  const result = await recordIntrusionSignal({
    signal: 'DATA_EXFILTRATION_TRAP',
    reason: detailedReason,
    actorId: session?.id || null,
    actorName: session?.fullName || null,
    actorRole: session?.role || null,
    device,
    req,
    metadata: {
      path: targetPath,
      userAgent: rawUa || 'غير متوفر',
      method: req.method,
      isExternalScanner: false,
    },
  });

  const res = NextResponse.json(
    {
      success: false,
      banned: result.autoBanned,
      code: result.autoBanned ? 'DEVICE_BANNED' : 'FORBIDDEN',
      message: result.autoBanned
        ? 'تم رفض الوصول وحظر الجهاز نهائياً لرصد محاولة سحب بيانات غير مشروعة.'
        : 'تم رفض الوصول لأسباب أمنية.',
    },
    { status: 403 }
  );

  if (result.autoBanned) {
    await clearServerSessionCookie().catch(() => {});
    const token = await signDeviceBanPayload({
      serial: result.serial || device.deviceSerial || 'SN-MR-LOCKED',
      fingerprint: device.primaryFingerprint || result.serial || 'TRAP',
      reason: 'رصد محاولة سحب بيانات أو الوصول لمسار إداري محظور.',
    });
    const opts = await buildHardwareBanCookieOpts(60 * 60 * 24 * 365 * 5);
    res.cookies.set(DEVICE_BAN_COOKIE_NAME, token, opts);
  }

  return res;
}

export async function GET(req: NextRequest) {
  return handleTrap(req);
}
export async function POST(req: NextRequest) {
  return handleTrap(req);
}
export async function PUT(req: NextRequest) {
  return handleTrap(req);
}
export async function DELETE(req: NextRequest) {
  return handleTrap(req);
}
