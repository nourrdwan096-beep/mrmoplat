'use client';

import React from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center font-sans">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center text-2xl mx-auto mb-4">
            ⚠️
          </div>
          <h2 className="text-2xl font-black text-slate-100 mb-2">حدث خطأ عام في النظام</h2>
          <p className="text-sm font-medium text-slate-400 mb-6 leading-relaxed">
            حدث خطأ غير متوقع أثناء معالجة الصفحة. يرجى إعادة المحاولة.
          </p>
          <button
            onClick={() => reset()}
            className="w-full py-3 px-6 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-black text-sm transition-all shadow-lg shadow-violet-600/25 cursor-pointer"
          >
            إعادة تحميل الصفحة
          </button>
          <div className="mt-6 text-[11px] text-slate-500 font-mono">
            Built With Developer & Designer NOUR M. EL-SAIED 💚 💚
          </div>
        </div>
      </body>
    </html>
  );
}
