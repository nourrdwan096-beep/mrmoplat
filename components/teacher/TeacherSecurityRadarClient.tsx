'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  ShieldBan,
  Lock,
  Unlock,
  RefreshCw,
  Search,
  AlertTriangle,
  Activity,
  Ban,
  CheckCircle2,
  Trash2,
  Radar,
  KeyRound,
  Cpu,
} from 'lucide-react';

interface SecurityAlertRow {
  id: string;
  actionType: string;
  category: 'auto_ban' | 'scraping' | 'trap' | 'exam' | 'auth';
  title: string;
  severity: 'medium' | 'high' | 'critical';
  ip: string;
  actorId: string | null;
  actorName: string;
  actorRole: string | null;
  serial: string | null;
  score: number | null;
  targetPath?: string | null;
  userAgent?: string | null;
  isExternalScanner?: boolean;
  createdAt: string;
}

interface BannedDeviceRow {
  id: string;
  deviceFingerprint: string;
  ipAddress: string | null;
  userAgentHash: string | null;
  reason: string;
  isBotScanner?: boolean;
  isAutoBan?: boolean;
  linkedActorId?: string | null;
  linkedActorName?: string | null;
  linkedSerial?: string | null;
  siblingFingerprints?: string[];
  sourceLabel?: string;
  createdAt: string;
}

interface RadarPayload {
  success: boolean;
  masterUnlocked: boolean;
  lockdownEnabled: boolean;
  lockdownReason: string;
  summary: {
    totalAlerts7d: number;
    activeBannedDevices: number;
    realDeviceBansCount?: number;
    externalBotBansCount?: number;
    autoBansCount: number;
    trapHitsCount: number;
    scrapingBlocksCount: number;
    examAlertsCount: number;
  };
  alerts: SecurityAlertRow[];
  bannedDevices: BannedDeviceRow[];
}

type CategoryFilter = 'all' | 'auto_ban' | 'trap' | 'scraping' | 'exam' | 'auth';

const CATEGORY_TABS: Array<{ key: CategoryFilter; label: string }> = [
  { key: 'all', label: 'الكل' },
  { key: 'auto_ban', label: 'حظر الأجهزة' },
  { key: 'trap', label: 'فخاخ القرصنة' },
  { key: 'scraping', label: 'سحب البيانات' },
  { key: 'exam', label: 'الامتحانات' },
  { key: 'auth', label: 'الدخول' },
];

export default function TeacherSecurityRadarClient() {
  const [data, setData] = useState<RadarPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Master Key Unlock (only needed for lockdown & manual hardware ban / alert purge)
  const [masterKeyInput, setMasterKeyInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // Active Section & Filters
  const [activeTab, setActiveTab] = useState<'alerts' | 'devices'>('alerts');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [deviceSourceFilter, setDeviceSourceFilter] = useState<'all' | 'real' | 'bots'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick Unban by Serial / Fingerprint / IP
  const [quickUnbanQuery, setQuickUnbanQuery] = useState('');
  const [confirmBulkAction, setConfirmBulkAction] = useState<'bots' | 'auto_all' | null>(null);

  // Manual Hardware Ban Form
  const [banIdentifier, setBanIdentifier] = useState('');
  const [banReason, setBanReason] = useState('');

  // Lockdown Custom Reason
  const [lockdownNote, setLockdownNote] = useState('');
  const [confirmUnbanId, setConfirmUnbanId] = useState<string | null>(null);

  const loadRadar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/security/radar', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.ok && json?.success) {
        setData(json);
      } else {
        setFeedback({ type: 'error', text: json?.error || 'تعذر تحميل بيانات رادار الأمان.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ في الاتصال بخادم الحماية.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRadar();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadRadar();
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [loadRadar]);

  const sendRadarAction = async (
    payload: Record<string, unknown>,
    buildSuccessMsg: string | ((json: Record<string, unknown>) => string)
  ) => {
    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/security/radar', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setFeedback({ type: 'error', text: json?.error || 'تعذر تنفيذ الإجراء الأمني.' });
        return false;
      }
      const msg = typeof buildSuccessMsg === 'function' ? buildSuccessMsg(json) : buildSuccessMsg;
      setFeedback({ type: 'success', text: msg });
      await loadRadar();
      return true;
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء تنفيذ الإجراء.' });
      return false;
    } finally {
      setBusyAction(false);
    }
  };

  const handleUnlockMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!masterKeyInput.trim()) return;
    setUnlocking(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/security/radar', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ action: 'unlock_radar', masterKey: masterKeyInput.trim() }),
      });
      const json = await res.json();
      if (res.ok && json?.success) {
        setMasterKeyInput('');
        setFeedback({ type: 'success', text: 'تم فتح أدوات التحكم الحساسة للمعلم بنجاح.' });
        await loadRadar();
      } else {
        setFeedback({ type: 'error', text: json?.error || 'كلمة السر الرئيسية غير صحيحة.' });
      }
    } finally {
      setUnlocking(false);
    }
  };

  const handleQuickUnban = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = quickUnbanQuery.trim();
    if (query.length < 3) return;
    const ok = await sendRadarAction(
      { action: 'unban_by_search', query },
      (json) => {
        const count = Number(json?.deletedCount || 1);
        return `تم رفع الحظر بالكامل عن (${query}) ومسح ${count} من البصمات والسجلات المرتبطة به.`;
      }
    );
    if (ok) {
      setQuickUnbanQuery('');
    }
  };

  const handleManualBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banIdentifier.trim()) return;
    const ok = await sendRadarAction(
      {
        action: 'ban_device',
        identifier: banIdentifier.trim(),
        reason: banReason.trim() || 'حظر يدوي لجهاز من لوحة رادار الأمان',
      },
      'تم حظر الجهاز بنجاح وإضافته إلى القائمة السوداء النهائية.'
    );
    if (ok) {
      setBanIdentifier('');
      setBanReason('');
    }
  };

  const filteredAlerts = useMemo(() => {
    const alerts = data?.alerts || [];
    const q = searchQuery.trim().toLowerCase();
    return alerts.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.actorName.toLowerCase().includes(q) ||
        (a.serial || '').toLowerCase().includes(q) ||
        a.ip.toLowerCase().includes(q) ||
        a.actionType.toLowerCase().includes(q)
      );
    });
  }, [data?.alerts, categoryFilter, searchQuery]);

  const filteredDevices = useMemo(() => {
    const list = data?.bannedDevices || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((d) => {
      if (deviceSourceFilter === 'real' && d.isBotScanner) return false;
      if (deviceSourceFilter === 'bots' && !d.isBotScanner) return false;
      if (!q) return true;
      return (
        d.deviceFingerprint.toLowerCase().includes(q) ||
        d.reason.toLowerCase().includes(q) ||
        (d.ipAddress || '').toLowerCase().includes(q) ||
        (d.linkedSerial || '').toLowerCase().includes(q) ||
        (d.linkedActorName || '').toLowerCase().includes(q) ||
        (d.siblingFingerprints || []).some((fp) => fp.toLowerCase().includes(q))
      );
    });
  }, [data?.bannedDevices, deviceSourceFilter, searchQuery]);

  const autoBannedCount = useMemo(
    () => (data?.bannedDevices || []).filter((d) => d.isAutoBan).length,
    [data?.bannedDevices]
  );

  const quickUnbanMatches = useMemo(() => {
    const q = quickUnbanQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const list = data?.bannedDevices || [];
    return list
      .filter(
        (d) =>
          d.deviceFingerprint.toLowerCase().includes(q) ||
          (d.ipAddress || '').toLowerCase().includes(q) ||
          (d.linkedSerial || '').toLowerCase().includes(q) ||
          (d.linkedActorName || '').toLowerCase().includes(q) ||
          (d.siblingFingerprints || []).some((fp) => fp.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [data?.bannedDevices, quickUnbanQuery]);

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('ar-EG', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const summary = data?.summary || {
    totalAlerts7d: 0,
    activeBannedDevices: 0,
    autoBansCount: 0,
    trapHitsCount: 0,
    scrapingBlocksCount: 0,
    examAlertsCount: 0,
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
            <Radar className="w-4 h-4" />
            <span>مركز الحماية الاستباقية وإدارة حظر الأجهزة</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            رادار الأمان وحماية المنصة
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
            مراقبة حية لمحاولات سحب البيانات وفخاخ المخترقين، مع نظام متكامل لرفع الحظر عن الأجهزة المحظورة تلقائياً بضغطة واحدة.
          </p>
        </div>

        <button
          type="button"
          onClick={loadRadar}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-black transition-colors shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث الرادار</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs sm:text-sm font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            إغلاق
          </button>
        </div>
      )}

      {/* Master Key Unlock Banner (For Lockdown, Manual Ban & Alert Purge) */}
      {data && !data.masterUnlocked && (
        <form
          onSubmit={handleUnlockMaster}
          className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-black text-slate-900 dark:text-white">
                أدوات الحظر اليدوي والإغلاق الطارئ مقفلة بكلمة السر الرئيسية
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">
                يمكنك الآن تصفح السجلات ورفع الحظر عن أي جهاز مباشرة دون انتظار؛ ولتفعيل الحماية القصوى أو تنفيذ حظر يدوي يرجى إدخال كلمة السر الرئيسية للمعلم.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full lg:w-auto">
            <input
              type="password"
              value={masterKeyInput}
              onChange={(e) => setMasterKeyInput(e.target.value)}
              placeholder="كلمة السر الرئيسية..."
              className="flex-1 lg:w-64 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={unlocking || !masterKeyInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black transition-colors disabled:opacity-50 shrink-0"
            >
              {unlocking ? 'جاري التحقق...' : 'فتح التحكم'}
            </button>
          </div>
        </form>
      )}

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>التنبيهات (7 أيام)</span>
            <Activity className="w-4 h-4 text-violet-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tabular-nums">
            {summary.totalAlerts7d}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>حظر تلقائي للأجهزة</span>
            <ShieldBan className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 tabular-nums">
            {summary.autoBansCount}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>صد الفخاخ والسحب</span>
            <ShieldAlert className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tabular-nums">
            {summary.trapHitsCount + summary.scrapingBlocksCount}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>الأجهزة المحظورة حالياً</span>
            <Cpu className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tabular-nums">
            {summary.activeBannedDevices}
          </div>
        </div>
      </div>

      {/* Emergency Lockdown Card */}
      <div
        className={`border rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          data?.lockdownEnabled
            ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              data?.lockdownEnabled
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {data?.lockdownEnabled ? <Lock className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                {data?.lockdownEnabled ? 'وضع الحماية القصوى مفعل الآن' : 'الوضع الأمني العادي مستقر'}
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">
              {data?.lockdownEnabled
                ? 'تم تعليق إنشاء الحسابات الجديدة مؤقتاً مع استمرار دخول الطلاب المسجلين والطاقم الإداري بشكل طبيعي.'
                : 'عند التعرض لهجوم تسجيل حسابات وهمية مكثف، يمكنك تفعيل وضع الحماية القصوى لإيقاف التسجيلات الجديدة مؤقتاً بضغطة واحدة.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!data?.lockdownEnabled && (
            <input
              type="text"
              value={lockdownNote}
              onChange={(e) => setLockdownNote(e.target.value)}
              placeholder="سبب التفعيل (اختياري)"
              disabled={!data?.masterUnlocked || busyAction}
              className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none disabled:opacity-50"
            />
          )}
          <button
            type="button"
            disabled={!data?.masterUnlocked || busyAction}
            onClick={() =>
              sendRadarAction(
                {
                  action: 'toggle_lockdown',
                  enabled: !data?.lockdownEnabled,
                  reason: lockdownNote.trim() || undefined,
                },
                data?.lockdownEnabled
                  ? 'تم إيقاف وضع الحماية القصوى وعودة التسجيلات للوضع الطبيعي.'
                  : 'تم تفعيل وضع الحماية القصوى بنجاح.'
              )
            }
            className={`px-4 py-2.5 rounded-xl text-xs font-black transition-colors disabled:opacity-50 flex items-center gap-2 ${
              data?.lockdownEnabled
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-rose-600 hover:bg-rose-700 text-white'
            }`}
          >
            {data?.lockdownEnabled ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>{data?.lockdownEnabled ? 'إلغاء الحماية القصوى' : 'تفعيل الحماية القصوى'}</span>
          </button>
        </div>
      </div>

      {/* Main Navigation Tabs + Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-colors ${
                activeTab === 'alerts'
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              سجل التنبيهات والهجمات ({summary.totalAlerts7d})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('devices')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-colors ${
                activeTab === 'devices'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              الأجهزة المحظورة ({summary.activeBannedDevices})
            </button>
          </div>

          <div className="relative flex-1 md:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بالسيريال، الاسم، السبب، أو IP..."
              className="w-full pr-9 pl-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {activeTab === 'alerts' ? (
          <div className="space-y-4">
            {/* Category Filters + Prune */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORY_TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setCategoryFilter(t.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      categoryFilter === t.key
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {(data?.alerts?.length || 0) > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      sendRadarAction(
                        { action: 'clear_alerts', mode: 'old' },
                        'تم أرشفة التنبيهات الأقدم من 24 ساعة بنجاح.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>أرشفة القديم</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      sendRadarAction(
                        { action: 'clear_alerts', mode: 'all' },
                        'تم تصفير سجل التنبيهات بالكامل بنجاح.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>تصفير السجل</span>
                  </button>
                </div>
              )}
            </div>

            {/* Alerts List */}
            {loading && !data ? (
              <div className="py-12 text-center text-xs font-bold text-slate-500">جاري مسح الأحداث الأمنية...</div>
            ) : filteredAlerts.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto" />
                <p className="text-sm font-black text-slate-800 dark:text-slate-200">
                  لا توجد تهديدات أو تنبيهات مطابقة حالياً
                </p>
                <p className="text-xs text-slate-500 font-medium">جميع طبقات الحماية تعمل بهدوء واستقرار.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAlerts.map((alert) => {
                  const isCritical = alert.severity === 'critical';
                  return (
                    <div
                      key={alert.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-black ${
                              isCritical
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {isCritical ? (
                              <ShieldBan className="w-3.5 h-3.5" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5" />
                            )}
                            <span>{isCritical ? 'حرج' : 'مرتفع'}</span>
                          </span>
                          <span className="text-sm font-black text-slate-900 dark:text-white">
                            {alert.title}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className={alert.isExternalScanner ? 'text-amber-600 dark:text-amber-400 font-bold' : ''}>
                            {alert.isExternalScanner ? 'بوت فحص خارجي (غير مسجل)' : alert.actorName}
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums" dir="ltr">
                            {alert.ip}
                          </span>
                          {alert.targetPath && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-rose-600 dark:text-rose-400" dir="ltr">
                                {alert.targetPath}
                              </span>
                            </>
                          )}
                          {alert.serial && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums" dir="ltr">
                                {alert.serial}
                              </span>
                            </>
                          )}
                          {alert.score !== null && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">مؤشر الخطر: {alert.score}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-xs font-bold text-slate-400 tabular-nums shrink-0">
                        {formatDate(alert.createdAt)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Reassuring Real vs External Bot Breakdown Bar + Bulk Auto-Unban Controls */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="space-y-1 text-xs">
                <div className="font-black text-slate-900 dark:text-white">
                  تصنيف السجل: أجهزة حقيقية/طلاب ({summary.realDeviceBansCount ?? 0}) · بوتات فحص إنترنت خارجية ({summary.externalBotBansCount ?? 0}) · حظر تلقائي ({autoBannedCount})
                </div>
                <p className="text-slate-500 dark:text-slate-400 font-medium">
                  السجلات التي تبدأ بـ <span className="font-mono font-bold" dir="ltr">SN-SEC-</span> هي بوتات فحص آلية من الإنترنت. وعند رفع الحظر عن أي جهاز يتم مسح جميع البصمات المرتبطة به وتصفير مؤشر الخطورة تلقائياً.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1">
                  <button
                    type="button"
                    onClick={() => setDeviceSourceFilter('all')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold ${deviceSourceFilter === 'all' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900' : 'text-slate-500'}`}
                  >
                    الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceSourceFilter('real')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold ${deviceSourceFilter === 'real' ? 'bg-rose-600 text-white' : 'text-slate-500'}`}
                  >
                    أجهزة حقيقية
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceSourceFilter('bots')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold ${deviceSourceFilter === 'bots' ? 'bg-amber-600 text-white' : 'text-slate-500'}`}
                  >
                    بوتات خارجية
                  </button>
                </div>

                {(summary.externalBotBansCount ?? 0) > 0 && (
                  confirmBulkAction === 'bots' ? (
                    <div className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={async () => {
                          await sendRadarAction(
                            { action: 'clear_external_bot_bans' },
                            (json) =>
                              `تم تنظيف ${Number(json?.deletedCount || 0)} من سجلات البوتات الخارجية بنجاح.`
                          );
                          setConfirmBulkAction(null);
                        }}
                        className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-black disabled:opacity-50"
                      >
                        تأكيد تنظيف البوتات
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBulkAction(null)}
                        className="px-2 py-1 rounded-md text-slate-600 dark:text-slate-300 text-xs font-bold"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => setConfirmBulkAction('bots')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-black transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>تنظيف البوتات الخارجية</span>
                    </button>
                  )
                )}

                {autoBannedCount > 1 && (
                  confirmBulkAction === 'auto_all' ? (
                    <div className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-lg p-1">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={async () => {
                          await sendRadarAction(
                            { action: 'unban_all_auto_bans' },
                            (json) =>
                              `تم رفع الحظر التلقائي عن ${Number(json?.deletedCount || 0)} سجل جهاز بنجاح مع الإبقاء على الحظر اليدوي.`
                          );
                          setConfirmBulkAction(null);
                        }}
                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black disabled:opacity-50"
                      >
                        تأكيد رفع الكل ({autoBannedCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBulkAction(null)}
                        className="px-2 py-1 rounded-md text-slate-600 dark:text-slate-300 text-xs font-bold"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => setConfirmBulkAction('auto_all')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>رفع الحظر التلقائي للكل</span>
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Targeted Specific-Device Unban Card (Primary Workflow) */}
            <div className="bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-4 space-y-3">
              <form
                onSubmit={handleQuickUnban}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
              >
                <div className="md:col-span-9 space-y-1">
                  <label className="text-xs font-black text-emerald-900 dark:text-emerald-300 block">
                    رفع الحظر عن جهاز بعينه (بالسيريال أو البصمة أو اسم الطالب أو عنوان الشبكة IP)
                  </label>
                  <input
                    type="text"
                    value={quickUnbanQuery}
                    onChange={(e) => setQuickUnbanQuery(e.target.value)}
                    disabled={busyAction}
                    placeholder="اكتب اسم الطالب أو الصق السيريال (SN-MR-...) لاختيار الجهاز ورفع الحظر عنه وحده"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                  />
                </div>

                <div className="md:col-span-3">
                  <button
                    type="submit"
                    disabled={busyAction || quickUnbanQuery.trim().length < 3}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>رفع الحظر عن هذا الجهاز</span>
                  </button>
                </div>
              </form>

              {/* Live Match Preview for Targeted Single-Device Unban */}
              {quickUnbanMatches.length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                  {quickUnbanMatches.map((m) => (
                    <div key={m.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                            {m.deviceFingerprint}
                          </span>
                          {m.linkedActorName && (
                            <span className="font-black text-emerald-700 dark:text-emerald-300">
                              ({m.linkedActorName})
                            </span>
                          )}
                          {m.ipAddress && (
                            <span className="font-mono text-slate-400" dir="ltr">
                              {m.ipAddress}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {m.reason}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={async () => {
                          const ok = await sendRadarAction(
                            {
                              action: 'unban_device',
                              id: m.id,
                              deviceFingerprint: m.deviceFingerprint,
                            },
                            `تم رفع الحظر عن الجهاز المحدد (${m.deviceFingerprint}) بنجاح.`
                          );
                          if (ok) setQuickUnbanQuery('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shrink-0 disabled:opacity-50"
                      >
                        رفع الحظر عن هذا الجهاز
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Manual Hardware Ban Form */}
            <form
              onSubmit={handleManualBan}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-4 space-y-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block">
                  حظر يدوي — سيريال الجهاز أو بصمته (SN-MR-...)
                </label>
                <input
                  type="text"
                  value={banIdentifier}
                  onChange={(e) => setBanIdentifier(e.target.value)}
                  disabled={!data?.masterUnlocked || busyAction}
                  placeholder="مثال: SN-MR-A1B2C3D4"
                  dir="ltr"
                  className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 disabled:opacity-50"
                />
              </div>

              <div className="md:col-span-5 space-y-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block">
                  سبب الحظر الذي سيظهر للجهاز المحظور
                </label>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  disabled={!data?.masterUnlocked || busyAction}
                  placeholder="مثال: محاولة سحب ملفات المنصة أو تلاعب بالنظام"
                  className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 disabled:opacity-50"
                />
              </div>

              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={!data?.masterUnlocked || busyAction || banIdentifier.trim().length < 4}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Ban className="w-4 h-4" />
                  <span>حظر الجهاز نهائياً</span>
                </button>
              </div>
            </form>

            {/* Banned Devices List */}
            {filteredDevices.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto" />
                <p className="text-sm font-black text-slate-800 dark:text-slate-200">
                  لا توجد أجهزة محظورة مسجلة
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-black text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-3">معرف / سيريال الجهاز</th>
                      <th className="py-3 px-3">سبب الحظر</th>
                      <th className="py-3 px-3">عنوان الشبكة</th>
                      <th className="py-3 px-3">تاريخ الحظر</th>
                      <th className="py-3 px-3 text-left">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {filteredDevices.map((dev) => {
                      const isConfirming = confirmUnbanId === dev.id;
                      const siblingCount = dev.siblingFingerprints?.length || 1;
                      return (
                        <tr key={dev.id} className="hover:bg-slate-50 dark:hover:bg-slate-950/60">
                          <td className="py-3 px-3">
                            <div className="font-mono font-black text-slate-900 dark:text-white tabular-nums" dir="ltr">
                              {dev.deviceFingerprint}
                            </div>
                            <div className="text-[11px] font-bold mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span
                                className={
                                  dev.isBotScanner
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }
                              >
                                {dev.sourceLabel || (dev.isBotScanner ? 'فحص بوت خارجي آلي (ليس طالباً)' : 'جهاز متصفح / حساب')}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className={dev.isAutoBan ? 'text-violet-600 dark:text-violet-400' : 'text-slate-600 dark:text-slate-400'}>
                                {dev.isAutoBan ? 'حظر تلقائي' : 'حظر يدوي'}
                              </span>
                              {siblingCount > 1 && (
                                <>
                                  <span className="text-slate-400">·</span>
                                  <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                                    يرفع كل البصمات المرتبطة: {siblingCount}
                                  </span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-700 dark:text-slate-300 max-w-md">
                            {dev.reason}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-500 tabular-nums" dir="ltr">
                            {dev.ipAddress || '—'}
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-500 tabular-nums">
                            {formatDate(dev.createdAt)}
                          </td>
                          <td className="py-3 px-3 text-left">
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={async () => {
                                    await sendRadarAction(
                                      {
                                        action: 'unban_device',
                                        id: dev.id,
                                        deviceFingerprint: dev.deviceFingerprint,
                                      },
                                      (json) => {
                                        const clearedCount = Array.isArray(json?.clearedFingerprints)
                                          ? json.clearedFingerprints.length
                                          : Number(json?.deletedCount || 1);
                                        return `تم رفع الحظر بالكامل عن (${dev.deviceFingerprint}) وتنظيف ${clearedCount} بصمة مرتبطة.`;
                                      }
                                    );
                                    setConfirmUnbanId(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs disabled:opacity-50"
                                >
                                  تأكيد الرفع
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmUnbanId(null)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => setConfirmUnbanId(dev.id)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-black text-xs transition-colors disabled:opacity-40"
                              >
                                رفع الحظر
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
