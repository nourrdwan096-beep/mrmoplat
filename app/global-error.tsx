'use client';

import React, { useEffect, useState } from 'react';

const GLOBAL_RELOAD_GUARD_KEY = 'mr_radwan_global_chunk_reload_ts';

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

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [isRecovering, setIsRecovering] = useState(false);

  useEffect(() => {
    console.error('Global error boundary:', error);
    if (typeof window === 'undefined') return;

    if (isChunkOrActionSkewError(error)) {
      const lastTry = Number(sessionStorage.getItem(GLOBAL_RELOAD_GUARD_KEY) || '0');
      const now = Date.now();
      if (now - lastTry > 30_000) {
        sessionStorage.setItem(GLOBAL_RELOAD_GUARD_KEY, String(now));
        setIsRecovering(true);
        clearRuntimeCaches().finally(() => {
          window.location.reload();
        });
      }
    }
  }, [error]);

  const handleFullReload = async () => {
    setIsRecovering(true);
    await clearRuntimeCaches();
    if (typeof window !== 'undefined') {
      window.location.reload();
    } else {
      reset();
    }
  };

  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center font-sans">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center text-2xl mx-auto mb-4">
            ⚠️
          </div>
          <h2 className="text-2xl font-black text-slate-100 mb-2">
            {isRecovering ? 'جاري تحديث نسخة التطبيق...' : 'حدث خطأ عام في النظام'}
          </h2>
          <p className="text-sm font-medium text-slate-400 mb-6 leading-relaxed">
            {isRecovering
              ? 'جاري مزامنة التحديث الجديد تلقائياً لإعادة فتح التطبيق بشكل سليم.'
              : 'حدث خطأ غير متوقع أثناء معالجة الصفحة. يرجى إعادة تحميل الصفحة.'}
          </p>
          <button
            onClick={handleFullReload}
            disabled={isRecovering}
            className="w-full py-3 px-6 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-black text-sm transition-all shadow-lg shadow-violet-600/25 cursor-pointer disabled:opacity-60"
          >
            {isRecovering ? 'جاري التحديث...' : 'إعادة تحميل الصفحة'}
          </button>
          <div className="mt-6 text-[11px] text-slate-500 font-mono">
            Built With Developer & Designer NOUR M. EL-SAIED 💚 💚
          </div>
        </div>
      </body>
    </html>
  );
}
