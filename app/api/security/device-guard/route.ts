import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  getServerSession,
  verifySameOriginRequest,
  buildHardwareBanCookieOpts,
  clearServerSessionCookie,
} from '@/lib/serverAuth';
import {
  DEVICE_BAN_COOKIE_NAME,
  signDeviceBanPayload,
  verifyDeviceBanToken,
} from '@/lib/sessionCrypto';
import {
  checkAndConsumeRateLimit,
  getClientIpAddress,
  sanitizePlainText,
} from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function filterStrictDeviceLookupTokens(tokens: unknown[]): string[] {
  const out = new Set<string>();
  for (const raw of tokens) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim();
    if (!clean || clean === 'SERVER' || clean === 'SERVER_ENVIRONMENT') continue;
    if (/^DEV-(MOBILE|DESKTOP|TABLET)-(ANDROID|WINDOWS|IOS|LINUX|OTHER)-\d+X\d+/i.test(clean)) continue;
    if (clean.length >= 6 && clean.length <= 160) {
      out.add(clean);
    }
  }
  return Array.from(out).slice(0, 15);
}

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ banned: false }, { status: 403 });
    }

    const ip = await getClientIpAddress(req);
    const rl = await checkAndConsumeRateLimit({
      scope: 'device_guard_ip',
      identifier: ip,
      maxAttempts: 90,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json({ banned: false }, { status: 429 });
    }

    const session = await getServerSession();
    // CRITICAL SAFETY RULE: NEVER lock out Teacher or Super Admin!
    if (session?.isTeacher || session?.role === 'teacher' || session?.role === 'super_admin') {
      const res = NextResponse.json({ banned: false, exempt: true });
      const clearOpts = await buildHardwareBanCookieOpts(0);
      res.cookies.set(DEVICE_BAN_COOKIE_NAME, '', clearOpts);
      return res;
    }

    const body = await req.json().catch(() => ({}));
    const primaryFingerprint = sanitizePlainText(body?.primaryFingerprint, 140);
    const hardwareSignature = sanitizePlainText(body?.hardwareSignature, 140);
    const deviceSerial = sanitizePlainText(body?.deviceSerial, 100);
    const candidateFingerprints = Array.isArray(body?.candidateFingerprints)
      ? body.candidateFingerprints.slice(0, 10)
      : [];

    // High-entropy tokens only (exclude generic hardwareCoreId alone to avoid identical phone model false positives)
    const strictTokens = filterStrictDeviceLookupTokens([
      primaryFingerprint,
      hardwareSignature,
      deviceSerial,
      ...candidateFingerprints.filter((c: unknown) => typeof c === 'string' && !c.startsWith('MR_PHY_')),
    ]);

    // 1. Check signed HttpOnly ban cookie first
    const banCookieVal = req.cookies.get(DEVICE_BAN_COOKIE_NAME)?.value;
    const verifiedCookieBan = await verifyDeviceBanToken(banCookieVal);

    if (verifiedCookieBan) {
      // Confirm the ban was NOT lifted by the Teacher in banned_devices!
      const lookupFps = filterStrictDeviceLookupTokens([
        verifiedCookieBan.serial,
        verifiedCookieBan.fingerprint,
        ...strictTokens,
      ]);
      if (lookupFps.length > 0) {
        const { data: activeBanRows } = await supabaseAdmin
          .from('banned_devices')
          .select('id, reason, device_fingerprint, created_at')
          .in('device_fingerprint', lookupFps)
          .limit(1);

        if (activeBanRows && activeBanRows.length > 0) {
          await clearServerSessionCookie().catch(() => {});
          return NextResponse.json({
            banned: true,
            serial: verifiedCookieBan.serial || deviceSerial || activeBanRows[0].device_fingerprint,
            reason: activeBanRows[0].reason || verifiedCookieBan.reason,
            bannedAt: activeBanRows[0].created_at || verifiedCookieBan.bannedAt,
          });
        } else {
          // Teacher unbanned this device! Clear the ban cookie immediately so legitimate access resumes.
          const clearRes = NextResponse.json({ banned: false, unbannedByAdmin: true });
          const clearOpts = await buildHardwareBanCookieOpts(0);
          clearRes.cookies.set(DEVICE_BAN_COOKIE_NAME, '', clearOpts);
          return clearRes;
        }
      }
    }

    // 2. Check database banned_devices by high-entropy device tokens (serial / hwSignature / persistent token)
    if (strictTokens.length > 0) {
      const { data: dbBan } = await supabaseAdmin
        .from('banned_devices')
        .select('id, reason, device_fingerprint, created_at')
        .in('device_fingerprint', strictTokens)
        .limit(1);

      if (dbBan && dbBan.length > 0) {
        const banRow = dbBan[0];
        const serialOut = deviceSerial || banRow.device_fingerprint;
        const reasonOut =
          banRow.reason || 'تم حظر هذا الجهاز نهائياً من دخول المنصة بواسطة نظام الحماية أو إدارة المنصة.';
        const signedBan = await signDeviceBanPayload({
          serial: serialOut,
          fingerprint: primaryFingerprint || banRow.device_fingerprint,
          reason: reasonOut,
          bannedAt: banRow.created_at || new Date().toISOString(),
        });
        await clearServerSessionCookie().catch(() => {});
        const res = NextResponse.json({
          banned: true,
          serial: serialOut,
          reason: reasonOut,
          bannedAt: banRow.created_at || new Date().toISOString(),
        });
        const cookieOpts = await buildHardwareBanCookieOpts(60 * 60 * 24 * 365 * 5);
        res.cookies.set(DEVICE_BAN_COOKIE_NAME, signedBan, cookieOpts);
        return res;
      }
    }

    return NextResponse.json({ banned: false });
  } catch {
    return NextResponse.json({ banned: false });
  }
}
