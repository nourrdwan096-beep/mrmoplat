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
  const isExternalScanner = !session?.id && !device.primaryFingerprint && !device.deviceSerial;

  const detailedReason = session?.id
    ? `محاولة وصول غير مصرح بها (${session.fullName}) إلى المسار المحظور (${targetPath})`
    : `فحص بوت خارجي غير مسجل استهدف (${targetPath})${rawUa ? ` · [${rawUa.slice(0, 60)}]` : ''}`;

  const result = await recordIntrusionSignal({
    signal: 'HONEYPOT_TRAP',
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
      isExternalScanner,
    },
  });

  const res = NextResponse.json(
    {
      success: false,
      banned: result.autoBanned,
      code: 'DEVICE_BANNED',
      message: 'تم رفض الوصول وحظر الجهاز نهائياً لرصد نشاط اختراق أو سحب بيانات غير مصرح به.',
    },
    { status: 403 }
  );

  if (result.autoBanned) {
    await clearServerSessionCookie().catch(() => {});
    const token = await signDeviceBanPayload({
      serial: result.serial || 'SN-SEC-LOCKED',
      fingerprint: device.primaryFingerprint || result.serial || 'TRAP',
      reason: 'رصد محاولة سحب بيانات أو الوصول لمسار محظور آلياً.',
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
