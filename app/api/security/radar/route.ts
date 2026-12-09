import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  requireTeacherSession,
  verifySameOriginRequest,
  revokeUserSessionsServer,
  isMasterUnlockVerified,
  verifyMasterKeyServer,
  setMasterUnlockCookie,
} from '@/lib/serverAuth';
import {
  banDeviceHardwareServer,
  checkAndConsumeRateLimit,
  getPlatformSecurityModeServer,
  isValidUuid,
  recordSecurityAlert,
  sanitizePlainText,
  setPlatformSecurityModeServer,
} from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const teacher = await requireTeacherSession();
    if (!teacher) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'teacher_radar_get',
      identifier: teacher.id,
      maxAttempts: 60,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429 });
    }

    const since7DaysIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [alertsRes, bannedRes, modeInfo] = await Promise.all([
      supabaseAdmin
        .from('audit_logs')
        .select('id, actor_id, actor_name, actor_role, action_type, target_id, ip_address, details, created_at')
        .eq('target_entity', 'security_alert')
        .gte('created_at', since7DaysIso)
        .order('created_at', { ascending: false })
        .limit(120),
      supabaseAdmin
        .from('banned_devices')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      getPlatformSecurityModeServer(),
    ]);

    const rawAlerts = alertsRes.data || [];
    const alerts = rawAlerts.map((row: any) => {
      const d = row.details || {};
      const actionType = String(row.action_type || 'SECURITY_EVENT');
      let category: 'auto_ban' | 'scraping' | 'trap' | 'exam' | 'auth' = 'auth';
      if (actionType.includes('AUTO_DEVICE_HARDWARE_BAN') || actionType.includes('MANUAL_DEVICE_HARDWARE_BAN')) {
        category = 'auto_ban';
      } else if (actionType.includes('HONEYPOT')) {
        category = 'trap';
      } else if (actionType.includes('EXAM')) {
        category = 'exam';
      } else if (actionType.includes('DOC_ACCESS') || actionType.includes('SCRAP') || actionType.includes('CROSS_USER')) {
        category = 'scraping';
      }

      return {
        id: row.id,
        actionType,
        category,
        title: String(d.title || 'حدث أمني'),
        severity: (d.severity || 'high') as 'medium' | 'high' | 'critical',
        ip: row.ip_address || 'غير محدد',
        actorId: row.actor_id || null,
        actorName: row.actor_name || 'زائر / بوت خارجي',
        actorRole: row.actor_role || null,
        serial: d.serial || null,
        score: d.score || null,
        targetPath: d.path ? String(d.path) : null,
        userAgent: d.userAgent ? String(d.userAgent) : null,
        isExternalScanner: Boolean(d.isExternalScanner || (!row.actor_id && String(d.serial || '').startsWith('SN-SEC-'))),
        createdAt: row.created_at,
      };
    });

    const bannedDevices = (bannedRes.data || []).map((b: any) => {
      const fp = String(b.device_fingerprint || '');
      const reason = String(b.reason || 'مخالفة أمنية');
      const isBotScanner =
        fp.startsWith('SN-SEC-') ||
        reason.includes('فحص بوت خارجي') ||
        reason.includes('مسار فخ أمني');
      return {
        id: b.id,
        deviceFingerprint: fp,
        ipAddress: b.ip_address || null,
        userAgentHash: b.user_agent || null,
        reason,
        isBotScanner,
        sourceLabel: isBotScanner ? 'فحص بوت خارجي آلي (ليس طالباً)' : 'جهاز متصفح / حساب',
        createdAt: b.created_at || b.banned_at || new Date().toISOString(),
      };
    });

    const autoBansCount = alerts.filter((a) => a.actionType === 'AUTO_DEVICE_HARDWARE_BAN').length;
    const trapHitsCount = alerts.filter((a) => a.category === 'trap').length;
    const scrapingBlocksCount = alerts.filter((a) => a.category === 'scraping').length;
    const examAlertsCount = alerts.filter((a) => a.category === 'exam').length;
    const realDeviceBansCount = bannedDevices.filter((d) => !d.isBotScanner).length;
    const externalBotBansCount = bannedDevices.filter((d) => d.isBotScanner).length;

    const masterUnlocked = await isMasterUnlockVerified();

    return NextResponse.json(
      {
        success: true,
        masterUnlocked,
        lockdownEnabled: modeInfo.lockdownEnabled,
        lockdownReason: modeInfo.reason,
        summary: {
          totalAlerts7d: alerts.length,
          activeBannedDevices: bannedDevices.length,
          realDeviceBansCount,
          externalBotBansCount,
          autoBansCount,
          trapHitsCount,
          scrapingBlocksCount,
          examAlertsCount,
        },
        alerts,
        bannedDevices,
      },
      {
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Radar error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }

    const teacher = await requireTeacherSession();
    if (!teacher) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    if (action === 'unlock_radar') {
      const key = String(body?.masterKey || '').trim();
      const valid = await verifyMasterKeyServer(key);
      if (!valid) {
        return NextResponse.json({ success: false, error: 'كلمة السر الرئيسية غير صحيحة' }, { status: 403 });
      }
      await setMasterUnlockCookie();
      return NextResponse.json({ success: true });
    }

    // Require Master Key unlock for destructive / global security controls
    const isUnlocked = await isMasterUnlockVerified();
    if (!isUnlocked) {
      return NextResponse.json(
        { success: false, requiresMasterKey: true, error: 'يرجى تأكيد كلمة السر الرئيسية للمعلم أولاً' },
        { status: 403 }
      );
    }

    if (action === 'toggle_lockdown') {
      const enabled = Boolean(body?.enabled);
      const reason = sanitizePlainText(body?.reason, 240);
      await setPlatformSecurityModeServer({
        lockdownEnabled: enabled,
        reason: reason || (enabled ? 'تفعيل وضع الحماية القصوى من المعلم' : 'إلغاء وضع الحماية القصوى'),
        actorId: teacher.id,
        actorName: teacher.fullName,
      });
      return NextResponse.json({ success: true, lockdownEnabled: enabled });
    }

    if (action === 'ban_device') {
      const identifier = sanitizePlainText(body?.identifier, 160);
      const reason = sanitizePlainText(body?.reason, 280) || 'حظر يدوي لجهاز من رادار الأمان';
      if (!identifier || identifier.length < 4) {
        return NextResponse.json({ success: false, error: 'يرجى إدخال سيريال أو بصمة جهاز صالحة' }, { status: 400 });
      }
      const res = await banDeviceHardwareServer({
        reason,
        device: {
          primaryFingerprint: identifier,
          deviceSerial: identifier,
        },
        bannedBy: teacher.id,
        isAutoIntrusion: false,
        req,
      });
      return NextResponse.json({ success: res.banned, serial: res.serial });
    }

    if (action === 'unban_device') {
      const id = body?.id;
      const fingerprint = sanitizePlainText(body?.deviceFingerprint, 160);
      if (id && isValidUuid(id)) {
        await supabaseAdmin.from('banned_devices').delete().eq('id', id);
      } else if (fingerprint) {
        await supabaseAdmin.from('banned_devices').delete().eq('device_fingerprint', fingerprint);
      } else {
        return NextResponse.json({ success: false, error: 'معرف الجهاز غير صالح' }, { status: 400 });
      }

      await recordSecurityAlert({
        actionType: 'MANUAL_DEVICE_UNBANNED',
        title: `رفع الحظر عن الجهاز (${fingerprint || id})`,
        actorId: teacher.id,
        actorName: teacher.fullName,
        actorRole: 'teacher',
        severity: 'medium',
        details: { id, fingerprint },
        req,
      });

      return NextResponse.json({ success: true });
    }

    if (action === 'revoke_student_sessions') {
      const studentId = String(body?.studentId || '').trim();
      if (!isValidUuid(studentId)) {
        return NextResponse.json({ success: false, error: 'معرف الطالب غير صالح' }, { status: 400 });
      }
      await revokeUserSessionsServer(studentId);
      await recordSecurityAlert({
        actionType: 'TEACHER_REVOKED_SESSIONS',
        title: `إنهاء جميع جلسات الحساب (${studentId}) من رادار الأمان`,
        actorId: teacher.id,
        actorName: teacher.fullName,
        actorRole: 'teacher',
        targetId: studentId,
        severity: 'high',
        req,
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'clear_external_bot_bans') {
      await supabaseAdmin
        .from('banned_devices')
        .delete()
        .like('device_fingerprint', 'SN-SEC-%');

      await recordSecurityAlert({
        actionType: 'CLEAR_EXTERNAL_BOT_BANS',
        title: 'تنظيف سجلات حظر البوتات الخارجية (SN-SEC)',
        actorId: teacher.id,
        actorName: teacher.fullName,
        actorRole: 'teacher',
        severity: 'medium',
        req,
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'clear_alerts') {
      await supabaseAdmin
        .from('audit_logs')
        .delete()
        .eq('target_entity', 'security_alert')
        .lt('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: 'إجراء غير معروف' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Radar action failed' }, { status: 500 });
  }
}
