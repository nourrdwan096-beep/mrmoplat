'use client';

import React, { useState } from 'react';
import {
  Download,
  Smartphone,
  Share,
  PlusSquare,
  MoreVertical,
  X,
  CheckCircle2,
  Bell,
} from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'navbar' | 'compact' | 'sidebar';
  className?: string;
}

export default function PWAInstallButton({
  variant = 'navbar',
  className = '',
}: PWAInstallButtonProps) {
  const { isReady, isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState<'ios' | 'android' | null>(null);
  const [justInstalled, setJustInstalled] = useState(false);

  // Never show when not hydrated yet or already running inside installed PWA standalone app
  if (!isReady || isInstalled) {
    return null;
  }

  // Show when browser supports direct prompt OR user is on Mobile (iOS / Android)
  const canShow = isInstallable || isIOS || isAndroid;
  if (!canShow) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setJustInstalled(true);
        return;
      }
    }
    if (isIOS) {
      setShowGuideModal('ios');
    } else if (isAndroid) {
      setShowGuideModal('android');
    }
  };

  if (justInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-black">
        <CheckCircle2 className="w-4 h-4" />
        <span>تم التثبيت ✓</span>
      </span>
    );
  }

  const buttonClasses =
    variant === 'sidebar'
      ? `w-full flex items-center justify-between gap-2 px-4 py-3 rounded-2xl font-black text-xs bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-md shadow-emerald-600/20 transition-all active:scale-95 ${className}`
      : variant === 'compact'
      ? `inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition-all active:scale-95 ${className}`
      : `inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-sm shadow-emerald-600/20 transition-all active:scale-95 ${className}`;

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={buttonClasses}
        title="تثبيت المنصة كتطبيق على جهازك"
      >
        <span className="flex items-center gap-1.5">
          <Download className="w-4 h-4 shrink-0" />
          <span>{variant === 'compact' ? 'تثبيت التطبيق' : 'تنزيل التطبيق'}</span>
        </span>
        {variant === 'sidebar' && <Smartphone className="w-4 h-4 opacity-90 shrink-0" />}
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[9990] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          dir="rtl"
          onClick={() => setShowGuideModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5 text-right"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-500/25">
                  <Smartphone className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {showGuideModal === 'ios'
                      ? 'تثبيت التطبيق على الآيفون والآيباد'
                      : 'تثبيت التطبيق على هاتفك (أندرويد)'}
                  </h3>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    Easy English مع مستر محمد رضوان
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(null)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {showGuideModal === 'ios' ? (
              <div className="space-y-3 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                <p className="flex items-center gap-2">
                  <Share className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>1. افتح المنصة في متصفح <strong>Safari</strong> واضغط على زر <strong>المشاركة (Share)</strong> بالأسفل.</span>
                </p>
                <p className="flex items-center gap-2">
                  <PlusSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>2. مرر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong> ثم اضغط <strong>إضافة</strong>.</span>
                </p>
                <p className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>3. افتح المنصة من الأيقونة على الشاشة الرئيسية واضغط <strong>السماح بالإشعارات</strong> لتصلك كل التنبيهات فوراً.</span>
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                <p className="flex items-center gap-2">
                  <MoreVertical className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>1. افتح قائمة المتصفح (<strong>⋮</strong> بالأعلى في Chrome أو Edge).</span>
                </p>
                <p className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>2. اختر <strong>تثبيت التطبيق (Install app)</strong> أو <strong>إضافة إلى الشاشة الرئيسية</strong>.</span>
                </p>
                <p className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>3. سيظهر التطبيق بأيقونته الخاصة ويستقبل جميع التحديثات والإشعارات تلقائياً.</span>
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(null)}
              className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition-colors"
            >
              فهمت، شكراً ✓
            </button>
          </div>
        </div>
      )}
    </>
  );
}
