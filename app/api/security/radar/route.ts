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
  clearSecurityStateForDeviceServer,
  getPlatformSecurityModeServer,
  isValidUuid,
  recordSecurityAlert,
  sanitizePlainText,
  setPlatformSecurityModeServer,
} from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function collectSiblingBannedFingerprints(seedRow: {
  id?: string;
  device_fingerprint?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  reason?: string | null;
  created_at?: string | null;
}): Promise<{ fingerprints: string[]; actorIds: string[] }> {
  const fpSet = new Set<string>();
  const actorSet = new Set<string>();

  if (seedRow.device_fingerprint) {
    fpSet.add(seedRow.device_fingerprint);
  }

  // 1. Check same-incident rows in banned_devices (identical ip_address + user_agent + reason)
  if (seedRow.ip_address && seedRow.reason) {
    try {
      let query = supabaseAdmin
        .from('banned_devices')
        .select('device_fingerprint')
        .eq('ip_address', seedRow.ip_address)
        .eq('reason', seedRow.reason);

      if (seedRow.user_agent) {
        query = query.eq('user_agent', seedRow.user_agent);
      }

      const { data: siblingRows } = await query.limit(20);
      for (const r of siblingRows || []) {
        if (r?.device_fingerprint) fpSet.add(String(r.device_fingerprint));
      }
    } catch {}
  }

  // 2. Check AUTO_DEVICE_HARDWARE_BAN / MANUAL_DEVICE_HARDWARE_BAN alerts linking all fingerprints of this device
  try {
    const { data: banAlerts } = await supabaseAdmin
      .from('audit_logs')
      .select('actor_id, details')
      .eq('target_entity', 'security_alert')
      .in('action_type', ['AUTO_DEVICE_HARDWARE_BAN', 'MANUAL_DEVICE_HARDWARE_BAN'])
      .order('created_at', { ascending: false })
      .limit(150);

    for (const alert of banAlerts || []) {
      const details = (alert as any)?.details || {};
      const serial = typeof details.serial === 'string' ? details.serial : '';
      const alertFps: string[] = Array.isArray(details.fingerprints)
        ? details.fingerprints.filter((x: unknown): x is string => typeof x === 'string')
        : [];

      const matches =
        (seedRow.device_fingerprint && serial === seedRow.device_fingerprint) ||
        (seedRow.device_fingerprint && alertFps.includes(seedRow.device_fingerprint));

      if (matches) {
        if (serial) fpSet.add(serial);
        alertFps.forEach((f) => fpSet.add(f));
        if ((alert as any)?.actor_id && isValidUuid((alert as any).actor_id)) {
          actorSet.add(String((alert as any).actor_id));
        }
      }
    }
  } catch {}

  return {
    fingerprints: Array.from(fpSet),
    actorIds: Array.from(actorSet),
  };
}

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
        .limit(150),
      supabaseAdmin
        .from('banned_devices')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150),
      getPlatformSecurityModeServer(),
    ]);

    const rawAlerts = alertsRes.data || [];
    const alerts = rawAlerts.map((row: any) => {
      const d = row.details || {};
      const actionType = String(row.action_type || 'SECURITY_EVENT');
      let category: 'auto_ban' | 'scraping' | 'trap' | 'exam' | 'auth' = 'auth';
      if (actionType.includes('AUTO_DEVICE_HARDWARE_BAN') || actionType.includes('MANUAL_DEVICE_HARDWARE_BAN')) {
        category = 'auto_ban';
      } else if (actionType.includes('HONEYPOT') || actionType.includes('DATA_EXFILTRATION_TRAP')) {
        category = 'trap';
      } else if (actionType.includes('EXAM')) {
        category = 'exam';
      } else if (
        actionType.includes('DOC_ACCESS') ||
        actionType.includes('SCRAP') ||
        actionType.includes('CROSS_USER') ||
        actionType.includes('PRIVILEGE_ESCALATION') ||
        actionType.includes('FORGED_TOKEN')
      ) {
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
        isExternalScanner: Boolean(
          d.isExternalScanner || (!row.actor_id && String(d.serial || '').startsWith('SN-SEC-'))
        ),
        createdAt: row.created_at,
      };
    });

    // Build lookup map from ban alerts to enrich banned_devices rows with auto-ban status, sibling count, and actor info
    const banMetaByFp = new Map<
      string,
      {
        isAutoBan: boolean;
        actorName: string | null;
        actorId: string | null;
        serial: string | null;
        siblingFingerprints: string[];
      }
    >();
    for (const row of rawAlerts) {
      if (row.action_type !== 'AUTO_DEVICE_HARDWARE_BAN' && row.action_type !== 'MANUAL_DEVICE_HARDWARE_BAN') {
        continue;
      }
      const d = row.details || {};
      const serial = typeof d.serial === 'string' ? d.serial : null;
      const fps: string[] = Array.isArray(d.fingerprints)
        ? d.fingerprints.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      if (serial && !fps.includes(serial)) fps.push(serial);
      const entry = {
        isAutoBan: row.action_type === 'AUTO_DEVICE_HARDWARE_BAN' || Boolean(d.autoBan),
        actorName: row.actor_id ? String(row.actor_name || '') : null,
        actorId: row.actor_id ? String(row.actor_id) : null,
        serial,
        siblingFingerprints: fps,
      };
      for (const fp of fps) {
        if (!banMetaByFp.has(fp)) banMetaByFp.set(fp, entry);
      }
    }

    const bannedDevices = (bannedRes.data || []).map((b: any) => {
      const fp = String(b.device_fingerprint || '');
      const reason = String(b.reason || 'مخالفة أمنية');
      const isBotScanner =
        fp.startsWith('SN-SEC-') ||
        reason.includes('فحص بوت خارجي') ||
        reason.includes('مسار فخ أمني');
      const meta = banMetaByFp.get(fp);
      const isAutoBan = Boolean(
        meta?.isAutoBan || isBotScanner || !b.banned_by
      );

      return {
        id: b.id,
        deviceFingerprint: fp,
        ipAddress: b.ip_address || null,
        userAgentHash: b.user_agent || null,
        reason,
        isBotScanner,
        isAutoBan,
        linkedActorId: meta?.actorId || null,
        linkedActorName: meta?.actorName || null,
        linkedSerial: meta?.serial || null,
        siblingFingerprints: meta?.siblingFingerprints || [fp],
        sourceLabel: isBotScanner
          ? 'فحص بوت خارجي آلي (ليس طالباً)'
          : meta?.actorName
          ? `جهاز مرتبط بـ (${meta.actorName})`
          : isAutoBan
          ? 'جهاز متصفح محظور تلقائياً'
          : 'جهاز محظور يدوياً',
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

    // UNBAN ACTIONS: Immediately available to authenticated Super Admin (Teacher) without disabled locks!
    if (action === 'unban_device') {
      const id = body?.id;
      const fingerprint = sanitizePlainText(body?.deviceFingerprint, 160);

      let seedRow: any = null;
      if (id && isValidUuid(id)) {
        const { data } = await supabaseAdmin
          .from('banned_devices')
          .select('id, device_fingerprint, ip_address, user_agent, reason, created_at')
          .eq('id', id)
          .maybeSingle();
        seedRow = data;
      }
      if (!seedRow && fingerprint) {
        const { data } = await supabaseAdmin
          .from('banned_devices')
          .select('id, device_fingerprint, ip_address, user_agent, reason, created_at')
          .eq('device_fingerprint', fingerprint)
          .maybeSingle();
        seedRow = data;
      }

      if (!seedRow && !fingerprint && !(id && isValidUuid(id))) {
        return NextResponse.json({ success: false, error: 'معرف الجهاز غير صالح' }, { status: 400 });
      }

      const { fingerprints: siblingFps, actorIds } = await collectSiblingBannedFingerprints(
        seedRow || { device_fingerprint: fingerprint }
      );
      if (fingerprint && !siblingFps.includes(fingerprint)) {
        siblingFps.push(fingerprint);
      }

      let deletedCount = 0;
      if (siblingFps.length > 0) {
        const { data: delRows } = await supabaseAdmin
          .from('banned_devices')
          .delete()
          .in('device_fingerprint', siblingFps)
          .select('id');
        deletedCount += delRows?.length || 0;
      }
      if (id && isValidUuid(id)) {
        const { data: delById } = await supabaseAdmin
          .from('banned_devices')
          .delete()
          .eq('id', id)
          .select('id');
        deletedCount += delById?.length || 0;
      }

      clearSecurityStateForDeviceServer([
        ...siblingFps,
        ...actorIds,
        seedRow?.ip_address,
      ]);

      await recordSecurityAlert({
        actionType: 'MANUAL_DEVICE_UNBANNED',
        title: `رفع الحظر الكامل عن الجهاز (${fingerprint || seedRow?.device_fingerprint || id})`,
        actorId: teacher.id,
        actorName: teacher.fullName,
        actorRole: 'teacher',
        severity: 'medium',
        details: { id, fingerprint, clearedFingerprints: siblingFps, deletedCount },
        req,
      });

      return NextResponse.json({
        success: true,
        deletedCount,
        clearedFingerprints: siblingFps,
      });
    }

    if (action === 'unban_by_search') {
      const query = sanitizePlainText(body?.query, 160);
      if (!query || query.length < 3) {
        return NextResponse.json(
          { success: false, error: 'يرجى إدخال سيريال الجهاز أو البصمة أو اسم الطالب أو عنوان الشبكة (IP)' },
          { status: 400 }
        );
      }

      const [{ data: fpMatches }, { data: ipMatches }, { data: actorAlerts }] = await Promise.all([
        supabaseAdmin
          .from('banned_devices')
          .select('id, device_fingerprint, ip_address, user_agent, reason, created_at')
          .ilike('device_fingerprint', `%${query}%`)
          .limit(30),
        supabaseAdmin
          .from('banned_devices')
          .select('id, device_fingerprint, ip_address, user_agent, reason, created_at')
          .eq('ip_address', query)
          .limit(30),
        supabaseAdmin
          .from('audit_logs')
          .select('actor_name, details')
          .eq('target_entity', 'security_alert')
          .in('action_type', ['AUTO_DEVICE_HARDWARE_BAN', 'MANUAL_DEVICE_HARDWARE_BAN'])
          .ilike('actor_name', `%${query}%`)
          .order('created_at', { ascending: false })
          .limit(15),
      ]);

      const actorMatchedFps = new Set<string>();
      for (const al of actorAlerts || []) {
        const d = (al as any)?.details || {};
        if (typeof d.serial === 'string' && d.serial) actorMatchedFps.add(d.serial);
        if (Array.isArray(d.fingerprints)) {
          for (const f of d.fingerprints) {
            if (typeof f === 'string' && f) actorMatchedFps.add(f);
          }
        }
      }

      let nameMatchedRows: any[] = [];
      if (actorMatchedFps.size > 0) {
        const { data: rowsByActor } = await supabaseAdmin
          .from('banned_devices')
          .select('id, device_fingerprint, ip_address, user_agent, reason, created_at')
          .in('device_fingerprint', Array.from(actorMatchedFps))
          .limit(30);
        nameMatchedRows = rowsByActor || [];
      }

      const directRows = [...(fpMatches || []), ...(ipMatches || []), ...nameMatchedRows];
      if (directRows.length === 0) {
        return NextResponse.json(
          { success: false, error: `لم يتم العثور على أي جهاز محظور يطابق (${query}).` },
          { status: 404 }
        );
      }

      const allFpsToClear = new Set<string>([query]);
      const allActorIds = new Set<string>();
      const allIps = new Set<string>([query]);

      for (const row of directRows) {
        if (row.device_fingerprint) allFpsToClear.add(row.device_fingerprint);
        if (row.ip_address) allIps.add(row.ip_address);
        const siblings = await collectSiblingBannedFingerprints(row);
        siblings.fingerprints.forEach((f) => allFpsToClear.add(f));
        siblings.actorIds.forEach((a) => allActorIds.add(a));
      }

      const fpsArr = Array.from(allFpsToClear);
      const { data: deletedRows } = await supabaseAdmin
        .from('banned_devices')
        .delete()
        .in('device_fingerprint', fpsArr)
        .select('id');

      clearSecurityStateForDeviceServer([...fpsArr, ...Array.from(allActorIds), ...Array.from(allIps)]);

      await recordSecurityAlert({
        actionType: 'MANUAL_DEVICE_UNBANNED_BY_QUERY',
        title: `رفع الحظر بالبحث المباشر (${query}) — ${deletedRows?.length || directRows.length} سجلات`,
        actorId: teacher.id,
        actorName: teacher.fullName,
        actorRole: 'teacher',
        severity: 'medium',
        details: { query, clearedFingerprints: fpsArr },
        req,
      });

      return NextResponse.json({
        success: true,
        deletedCount: deletedRows?.length || directRows.length,
        clearedFingerprints: fpsArr,
      });
    }

    if (action === 'clear_external_bot_bans') {
      const { data: delBots } = await supabaseAdmin
        .from('banned_devices')
        .delete()
        .like('device_fingerprint', 'SN-SEC-%')
        .select('device_fingerprint, ip_address');

      clearSecurityStateForDeviceServer(
        (delBots || []).flatMap((r: any) => [r?.device_fingerprint, r?.ip_address])
      );

      await recordSecurityAlert({
        actionType: 'CLEAR_EXTERNAL_BOT_BANS',
        title: `تنظيف سجلات حظر البوتات الخارجية (${delBots?.length || 0} سجل)`,
        actorId: teacher.id,
        actorName: teacher.fullName,
        actorRole: 'teacher',
        severity: 'medium',
        req,
      });
      return NextResponse.json({ success: true, deletedCount: delBots?.length || 0 });
    }

    if (action === 'unban_all_auto_bans') {
      // Lifts ALL auto-banned rows (records with banned_by IS NULL or SN-SEC-%) while keeping explicit manual Teacher bans
      const { data: autoRows } = await supabaseAdmin
        .from('banned_devices')
        .select('id, device_fingerprint, ip_address, banned_by')
        .or('banned_by.is.null,device_fingerprint.like.SN-SEC-%')
        .limit(500);

      const ids = (autoRows || []).map((r: any) => r.id).filter(Boolean);
      let deletedCount = 0;
      if (ids.length > 0) {
        const { data: delRes } = await supabaseAdmin
          .from('banned_devices')
          .delete()
          .in('id', ids)
          .select('id');
        deletedCount = delRes?.length || ids.length;
      }

      clearSecurityStateForDeviceServer(
        (autoRows || []).flatMap((r: any) => [r?.device_fingerprint, r?.ip_address])
      );

      await recordSecurityAlert({
        actionType: 'UNBAN_ALL_AUTO_BANNED_DEVICES',
        title: `رفع الحظر التلقائي عن جميع الأجهزة (${deletedCount} سجل)`,
        actorId: teacher.id,
        actorName: teacher.fullName,
        actorRole: 'teacher',
        severity: 'medium',
        details: { deletedCount },
        req,
      });

      return NextResponse.json({ success: true, deletedCount });
    }

    if (action === 'clear_alerts') {
      const mode = body?.mode === 'all' ? 'all' : 'old';
      let query = supabaseAdmin
        .from('audit_logs')
        .delete()
        .eq('target_entity', 'security_alert');

      if (mode !== 'all') {
        query = query.lt('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
      }
      await query;
      return NextResponse.json({ success: true, mode });
    }

    // Require Master Key unlock for platform-wide lockdown / manual hardware ban / session revocation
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

    return NextResponse.json({ success: false, error: 'إجراء غير معروف' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Radar action failed' }, { status: 500 });
  }
}
