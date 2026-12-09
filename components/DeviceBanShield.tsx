'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { ShieldBan, RefreshCw, Lock, AlertOctagon, Copy, Check } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

interface BanState {
  banned: boolean;
  serial: string;
  reason: string;
  bannedAt: string;
}

const BAN_LOCAL_FLAG = 'mr_device_banned';
const BAN_INFO_KEY = 'mr_banned_device_info';
const BAN_CACHE_NAME = 'mr-radwan-ban-vault-v1';
const BAN_CACHE_URL = '/__hw_ban_record__';
const BAN_IDB_NAME = 'MR_RADWAN_BAN_VAULT';
const BAN_IDB_STORE = 'ban_records';

function readCachedBanFromStorage(): BanState | null {
  if (typeof window === 'undefined') return null;
  try {
    const flag = localStorage.getItem(BAN_LOCAL_FLAG) || sessionStorage.getItem(BAN_LOCAL_FLAG);
    const rawInfo = localStorage.getItem(BAN_INFO_KEY) || sessionStorage.getItem(BAN_INFO_KEY);
    if (flag === 'true') {
      const parsed = rawInfo ? JSON.parse(rawInfo) : {};
      return {
        banned: true,
        serial: parsed.serial || 'SN-MR-LOCKED',
        reason: parsed.reason || 'تم حظر هذا الجهاز نهائياً من دخول المنصة.',
        bannedAt: parsed.bannedAt || new Date().toISOString(),
      };
    }
  } catch {}
  return null;
}

async function readDeepBanVault(): Promise<BanState | null> {
  if (typeof window === 'undefined') return null;
  // 1. Check CacheStorage
  try {
    if ('caches' in window) {
      const cache = await caches.open(BAN_CACHE_NAME);
      const res = await cache.match(BAN_CACHE_URL);
      if (res) {
        const data = await res.json();
        if (data?.banned) {
          return {
            banned: true,
            serial: data.serial || 'SN-MR-LOCKED',
            reason: data.reason || 'تم حظر هذا الجهاز نهائياً من دخول المنصة.',
            bannedAt: data.bannedAt || new Date().toISOString(),
          };
        }
      }
    }
  } catch {}

  // 2. Check IndexedDB
  return new Promise((resolve) => {
    try {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(BAN_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BAN_IDB_STORE)) {
          db.createObjectStore(BAN_IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(BAN_IDB_STORE)) return resolve(null);
          const tx = db.transaction(BAN_IDB_STORE, 'readonly');
          const store = tx.objectStore(BAN_IDB_STORE);
          const getReq = store.get('active_ban');
          getReq.onsuccess = () => {
            const val = getReq.result;
            if (val?.banned) {
              resolve({
                banned: true,
                serial: val.serial || 'SN-MR-LOCKED',
                reason: val.reason || 'تم حظر هذا الجهاز نهائياً من دخول المنصة.',
                bannedAt: val.bannedAt || new Date().toISOString(),
              });
            } else {
              resolve(null);
            }
          };
          getReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function persistDeepBanVault(info: BanState): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BAN_LOCAL_FLAG, 'true');
    localStorage.setItem(BAN_INFO_KEY, JSON.stringify(info));
    sessionStorage.setItem(BAN_LOCAL_FLAG, 'true');
    sessionStorage.setItem(BAN_INFO_KEY, JSON.stringify(info));
  } catch {}

  try {
    if ('caches' in window) {
      const cache = await caches.open(BAN_CACHE_NAME);
      await cache.put(
        BAN_CACHE_URL,
        new Response(JSON.stringify(info), { headers: { 'content-type': 'application/json' } })
      );
    }
  } catch {}

  try {
    if (window.indexedDB) {
      const req = indexedDB.open(BAN_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BAN_IDB_STORE)) {
          db.createObjectStore(BAN_IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(BAN_IDB_STORE)) return;
          const tx = db.transaction(BAN_IDB_STORE, 'readwrite');
          tx.objectStore(BAN_IDB_STORE).put({ id: 'active_ban', ...info });
        } catch {}
      };
    }
  } catch {}
}

async function clearAllBanVaults(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(BAN_LOCAL_FLAG);
    localStorage.removeItem(BAN_INFO_KEY);
    localStorage.removeItem('mr_radwan_banned_devices');
    sessionStorage.removeItem(BAN_LOCAL_FLAG);
    sessionStorage.removeItem(BAN_INFO_KEY);
  } catch {}

  try {
    if ('caches' in window) {
      await caches.delete(BAN_CACHE_NAME);
    }
  } catch {}

  try {
    if (window.indexedDB) {
      indexedDB.deleteDatabase(BAN_IDB_NAME);
    }
  } catch {}
}

export default function DeviceBanShield({ children }: { children: React.ReactNode }) {
  const { currentRole, logout } = useAuth();
  const isTeacherAccount = currentRole === 'teacher' || currentRole === 'super_admin';

  const [banState, setBanState] = useState<BanState | null>(() => {
    if (typeof window === 'undefined') return null;
    return readCachedBanFromStorage();
  });
  const [isRechecking, setIsRechecking] = useState(false);
  const [recheckStatus, setRecheckStatus] = useState<string | null>(null);
  const [copiedSerial, setCopiedSerial] = useState(false);
  const loggedOutOnBanRef = useRef(false);
  const isBannedRef = useRef(Boolean(banState?.banned));

  useEffect(() => {
    isBannedRef.current = Boolean(banState?.banned);
  }, [banState?.banned]);

  const verifyWithServer = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false;
    if (isTeacherAccount) {
      setBanState(null);
      await clearAllBanVaults();
      return false;
    }

    try {
      const { getStrictDeviceIdentity } = await import('@/lib/deviceSecurity');
      const identity = await getStrictDeviceIdentity();

      const res = await fetch('/api/security/device-guard', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          primaryFingerprint: identity.primaryFingerprint,
          hardwareSignature: identity.hardwareSignature,
          deviceSerial: identity.deviceSerial,
          candidateFingerprints: identity.candidateFingerprints,
        }),
      });

      if (!res.ok) return isBannedRef.current;
      const data = await res.json();

      if (data?.exempt) {
        setBanState(null);
        setRecheckStatus(null);
        await clearAllBanVaults();
        return false;
      }

      if (data?.banned) {
        const nextBan: BanState = {
          banned: true,
          serial: String(data.serial || identity.deviceSerial || 'SN-MR-LOCKED'),
          reason: String(data.reason || 'تم حظر هذا الجهاز نهائياً من دخول المنصة.'),
          bannedAt: String(data.bannedAt || new Date().toISOString()),
        };
        setBanState(nextBan);
        await persistDeepBanVault(nextBan);
        if (!loggedOutOnBanRef.current && currentRole === 'student') {
          loggedOutOnBanRef.current = true;
          try {
            await logout();
          } catch {}
        }
        return true;
      }

      // Server explicitly confirmed device is NOT banned (e.g., Teacher unbanned it!)
      setBanState(null);
      setRecheckStatus(null);
      await clearAllBanVaults();
      return false;
    } catch {
      // Fail open on transient network hiccups unless local ban vault is active
      return isBannedRef.current;
    }
  }, [currentRole, isTeacherAccount, logout]);

  useEffect(() => {
    if (isTeacherAccount) {
      setBanState(null);
      clearAllBanVaults();
      return;
    }

    let active = true;
    // Check deep vaults immediately (IndexedDB / CacheStorage) in case localStorage was cleared
    readDeepBanVault().then((vaultBan) => {
      if (active && vaultBan?.banned) {
        setBanState((prev) => prev || vaultBan);
      }
    });

    verifyWithServer();

    const handleInstantBanEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail || {};
      const nextBan: BanState = {
        banned: true,
        serial: String(detail.serial || 'SN-MR-LOCKED'),
        reason: String(detail.reason || 'تم رصد محاولة اختراق أو سحب بيانات غير مصرح بها وتم حظر الجهاز نهائياً.'),
        bannedAt: new Date().toISOString(),
      };
      setBanState(nextBan);
      persistDeepBanVault(nextBan);
    };

    window.addEventListener('mr_device_banned_event', handleInstantBanEvent);
    return () => {
      active = false;
      window.removeEventListener('mr_device_banned_event', handleInstantBanEvent);
    };
  }, [isTeacherAccount, verifyWithServer]);

  // Automatic silent background polling while locked so unbanning from Teacher Radar unlocks immediately
  const isLocked = Boolean(!isTeacherAccount && banState?.banned);
  useEffect(() => {
    if (!isLocked) return;

    const intervalId = window.setInterval(() => {
      verifyWithServer();
    }, 15000);

    const handleFocusCheck = () => {
      if (document.visibilityState === 'visible') {
        verifyWithServer();
      }
    };

    window.addEventListener('focus', handleFocusCheck);
    document.addEventListener('visibilitychange', handleFocusCheck);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocusCheck);
      document.removeEventListener('visibilitychange', handleFocusCheck);
    };
  }, [isLocked, verifyWithServer]);

  const handleRecheck = async () => {
    setIsRechecking(true);
    setRecheckStatus(null);
    try {
      const stillBanned = await verifyWithServer();
      if (stillBanned) {
        setRecheckStatus('ما زال الحظر سارياً على هذا الجهاز من الخادم. أرسل السيريال أعلاه للمعلم لرفعه.');
      }
    } finally {
      setIsRechecking(false);
    }
  };

  const handleCopySerial = async () => {
    if (!banState?.serial) return;
    try {
      await navigator.clipboard.writeText(banState.serial);
      setCopiedSerial(true);
      window.setTimeout(() => setCopiedSerial(false), 2500);
    } catch {
      setCopiedSerial(false);
    }
  };

  // Strict exemption for Teacher / Super Admin
  if (isLocked && banState) {
    let formattedDate = '';
    try {
      formattedDate = new Date(banState.bannedAt).toLocaleString('ar-EG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {}

    return (
      <div
        dir="rtl"
        onContextMenu={(e) => e.preventDefault()}
        onCopy={(e) => e.preventDefault()}
        className="fixed inset-0 z-[999999] bg-black text-white flex flex-col items-center justify-center p-5 sm:p-8 select-none overflow-y-auto"
      >
        <div className="w-full max-w-lg border border-red-900/60 bg-zinc-950 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 text-center">
          <div className="mx-auto w-20 h-20 rounded-2xl bg-red-950/70 border border-red-700/60 flex items-center justify-center">
            <ShieldBan className="w-10 h-10 text-red-500" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-black tracking-wide text-red-400">
              <Lock className="w-3.5 h-3.5" />
              <span>إغلاق أمني دائم على مستوى الجهاز</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              تم حظر هذا الجهاز نهائياً من دخول المنصة
            </h1>
            <p className="text-sm text-zinc-400 font-medium leading-relaxed">
              هذا الجهاز غير مصرح له بالوصول إلى منصة مستر محمد رضوان التعليمية أو أي من خدماتها أو محتوياتها.
            </p>
          </div>

          <div className="bg-black border border-zinc-800 rounded-2xl p-4 text-right space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertOctagon className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-zinc-500">سبب الحظر المسجل</div>
                <div className="text-xs sm:text-sm font-bold text-red-300 leading-relaxed">
                  {banState.reason}
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-zinc-900 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-zinc-500 font-bold">السيريال المحظور:</span>
                <span className="font-mono font-black text-zinc-200 tabular-nums select-text" dir="ltr">
                  {banState.serial}
                </span>
                <button
                  type="button"
                  onClick={handleCopySerial}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-200 transition-colors"
                >
                  {copiedSerial ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedSerial ? 'تم النسخ' : 'نسخ السيريال'}</span>
                </button>
              </div>
              {formattedDate && (
                <div className="text-[11px] text-zinc-500 font-bold tabular-nums">
                  {formattedDate}
                </div>
              )}
            </div>
          </div>

          <p className="text-[11px] text-zinc-500 font-bold leading-relaxed">
            تنبيه: تغيير الحساب أو البريد الإلكتروني أو مسح بيانات المتصفح أو تبديل الشبكة لن يرفع الحظر عن هذا الجهاز الفعلي، ولا يُرفع الإغلاق إلا بقرار مباشر من المعلم (ويُفتح تلقائياً فور رفع الحظر).
          </p>

          {recheckStatus && (
            <div className="px-3 py-2.5 rounded-xl bg-red-950/50 border border-red-900/60 text-xs font-bold text-red-300">
              {recheckStatus}
            </div>
          )}

          <button
            type="button"
            onClick={handleRecheck}
            disabled={isRechecking}
            className="w-full py-3.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-black text-zinc-200 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isRechecking ? 'animate-spin' : ''}`} />
            <span>{isRechecking ? 'جاري التحقق من حالة الجهاز...' : 'إعادة التحقق من حالة الحظر'}</span>
          </button>

          <div className="pt-3 border-t border-zinc-900 text-[11px] text-zinc-600 font-bold">
            Built With Developer &amp; Designer NOUR M. EL-SAIED 💚 💚
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
