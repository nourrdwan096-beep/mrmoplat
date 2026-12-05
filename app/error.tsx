'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Home } from 'lucide-react';

const RELOAD_GUARD_KEY = 'mr_radwan_chunk_reload_ts';

function isChunkOrActionSkewError(error: Error | null | undefined): boolean {
  const msg = `${error?.name || ''} ${error?.message || ''}`.toLowerCase();
  return (
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('failed to find server action') ||
    msg.includes('dynamically imported module') ||
    msg.includes('importing a module script failed')
  );
}

async function clearRuntimeCaches(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => !k.includes('device-vault'))
          .map((k) => caches.delete(k).catch(() => false))
      );
    }
  } catch {}
}

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [isRecovering, setIsRecovering] = useState(false);

  useEffect(() => {
    console.error('App runtime error:', error);
    if (typeof window === 'undefined') return;

    if (isChunkOrActionSkewError(error)) {
      const lastTry = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
      const now = Date.now();
      if (now - lastTry > 30_000) {
        sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
        setIsRecovering(true);
        clearRuntimeCaches().finally(() => {
          window.location.reload();
        });
      }
    }
  }, [error]);

  const handleManualReload = async () => {
    setIsRecovering(true);
    await clearRuntimeCaches();
    if (typeof window !== 'undefined') {
      window.location.reload();
    } else {
      reset();
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center font-sans" dir="rtl">
      <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center text-2xl mb-4">
        ⚠️
      </div>
      <h2 className="text-2xl font-black text-slate-100 mb-2">
        {isRecovering ? 'جاري تحديث نسخة المنصة تلقائياً...' : 'حدث خطأ غير متوقع'}
      </h2>
      <p className="text-sm font-medium text-slate-400 max-w-md mb-6 leading-relaxed">
        {isRecovering
          ? 'تم إصدار تحديث جديد للمنصة وجاري مزامنة الملفات تلقائياً لاستقرار التجربة.'
          : 'حدث خطأ أثناء تحميل هذه الصفحة. يرجى تحديث الصفحة أو العودة إلى الصفحة الرئيسية.'}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          onClick={() => reset()}
          disabled={isRecovering}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-sm transition-all shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${isRecovering ? 'animate-spin' : ''}`} />
          <span>إعادة المحاولة</span>
        </button>
        <button
          onClick={handleManualReload}
          disabled={isRecovering}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-black text-sm transition-all shadow-lg shadow-violet-600/20 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${isRecovering ? 'animate-spin' : ''}`} />
          <span>تحديث كامل للتطبيق</span>
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-bold text-sm transition-all"
        >
          <Home className="w-4 h-4" />
          <span>الرئيسية</span>
        </Link>
      </div>
      <div className="mt-12 text-xs text-slate-500 font-mono">
        Built With Developer & Designer NOUR M. EL-SAIED 💚 💚
      </div>
    </div>
  );
}
