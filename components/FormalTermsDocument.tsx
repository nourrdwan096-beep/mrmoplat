'use client';

import React from 'react';
import {
  ShieldCheck,
  Lock,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  Scale,
  FileCheck2,
  Fingerprint,
} from 'lucide-react';
import {
  PLATFORM_POLICIES_DATA,
  PLATFORM_TERMS_VERSION,
  PolicyArticle,
} from '@/lib/policiesData';

interface FormalTermsDocumentProps {
  mode?: 'full' | 'compact';
  articles?: PolicyArticle[];
  className?: string;
}

/**
 * Official White-Paper Legal & Academic Charter ("ورقة بيضاء" - شروط السياسات والاستخدام)
 * Styled like a clean, prestigious printed white-paper charter while supporting both Light and Dark modes cleanly.
 */
export default function FormalTermsDocument({
  mode = 'full',
  articles = PLATFORM_POLICIES_DATA,
  className = '',
}: FormalTermsDocumentProps) {
  const isCompact = mode === 'compact';

  return (
    <div
      dir="rtl"
      className={`relative rounded-3xl overflow-hidden border-2 border-slate-300 dark:border-slate-700 bg-[#FFFFFF] dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xl transition-colors ${className}`}
    >
      {/* Top Official Double-Rule Parchment Accent */}
      <div className="h-2 bg-gradient-to-r from-emerald-700 via-slate-900 to-amber-600 dark:from-emerald-500 dark:via-violet-500 dark:to-amber-400" />

      {/* Document Official Letterhead */}
      <div
        className={`${
          isCompact ? 'px-5 py-5' : 'px-6 sm:px-10 py-7 sm:py-9'
        } border-b-2 border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 flex items-center justify-center shrink-0 shadow-md border border-slate-700 dark:border-slate-300">
              <Scale className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-[11px] font-black tracking-wide px-2.5 py-0.5 rounded-md bg-slate-900 text-white dark:bg-emerald-500/20 dark:text-emerald-300 border border-slate-800 dark:border-emerald-500/40">
                  الوثيقة الرسمية المعتمدة
                </span>
                <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                  REF: {PLATFORM_TERMS_VERSION}
                </span>
              </div>
              <h2
                className={`${
                  isCompact ? 'text-lg sm:text-xl' : 'text-xl sm:text-3xl'
                } font-black text-slate-950 dark:text-white tracking-tight`}
              >
                شروط السياسات والاستخدام — منصة Easy English
              </h2>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-400 mt-1">
                الملكية الحصرية والإشراف الأكاديمي: مستر / محمد رضوان · التعليم الإعدادي والثانوي (العام والأزهري)
              </p>
            </div>
          </div>

          <div className="hidden sm:flex flex-col items-end text-left text-[11px] font-bold text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 rounded-xl shadow-xs">
            <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-black">
              <Fingerprint className="w-3.5 h-3.5" />
              وثيقة ملزمة قانونياً وبرمجياً
            </span>
            <span className="mt-0.5">إجمالي المواد المعتمدة: {PLATFORM_POLICIES_DATA.length} مواد</span>
          </div>
        </div>

        {/* Dual Assurance & Deterrence Preamble Grid */}
        <div className={`grid grid-cols-1 ${isCompact ? 'gap-2.5 mt-4' : 'md:grid-cols-2 gap-4 mt-6'}`}>
          <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-50/90 dark:bg-rose-950/35 border border-rose-300/80 dark:border-rose-800/70 text-right">
            <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 font-black text-xs mb-1">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>إنذار وتوثيق تقني للمخالفين ومسربي المحتوى</span>
            </div>
            <p className="text-[11px] sm:text-xs font-semibold text-rose-950/90 dark:text-rose-200/90 leading-relaxed">
              توثّق المنصة برمجياً <strong className="font-black">السيريال الرقمي والبصمة العتادية لجهازك</strong> مع علامات مائية مشفرة داخل الفيديوهات والامتحانات؛ لذا فإن أي محاولة تسجيل شاشة أو تسريب أو تحايل تكشف هوية المسرب وسيريال جهازه الفعلي وتُفرض عليها عقوبة الحظر العتادي الدائم فوراً.
            </p>
          </div>

          <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-300/80 dark:border-emerald-800/70 text-right">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-black text-xs mb-1">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>ضمان حماية بيانات الطالب وخصوصيته الكاملة</span>
            </div>
            <p className="text-[11px] sm:text-xs font-semibold text-emerald-950/90 dark:text-emerald-200/90 leading-relaxed">
              تطمين كامل لطلابنا وأولياء الأمور: نظام تتبع السيريال يقتصر على تأمين الجلسة ومنع التسريب فقط، ولا يصل إطلاقاً إلى صورك أو ملفاتك أو بيانات هاتفك. كافة بياناتك وكلمات مرورك وصور الهوية <strong className="font-black">مشفرة ومحفوظة بسرية تامة لمنع أي تسريب</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Articles Body (White-Paper Sheet) */}
      <div
        className={`${
          isCompact
            ? 'p-4 sm:p-6 max-h-[52vh] overflow-y-auto space-y-5 custom-scrollbar'
            : 'p-6 sm:p-10 space-y-8'
        } bg-white dark:bg-slate-950`}
      >
        {articles.map((article, index) => {
          const Icon = article.icon;
          return (
            <section
              key={article.id}
              id={article.id}
              className={`${
                index < articles.length - 1
                  ? 'pb-6 border-b border-slate-200 dark:border-slate-800'
                  : 'pb-1'
              } space-y-3.5 text-right`}
            >
              {/* Article Title Row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-emerald-700 dark:text-emerald-400">
                        {article.articleNumber}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        • {article.category}
                      </span>
                    </div>
                    <h3
                      className={`${
                        isCompact ? 'text-sm sm:text-base' : 'text-base sm:text-xl'
                      } font-black text-slate-950 dark:text-white leading-snug`}
                    >
                      {article.title}
                    </h3>
                  </div>
                </div>

                <span className="text-[10px] sm:text-xs font-black px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                  {article.badge}
                </span>
              </div>

              {/* Concise Legal Summary */}
              <p className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 px-4 py-3 rounded-xl border-r-4 border-slate-900 dark:border-emerald-500 leading-relaxed">
                {article.summary}
              </p>

              {/* Formal Clauses */}
              <div className="space-y-2 pr-1">
                {article.clauses.map((clause, cIdx) => (
                  <div
                    key={cIdx}
                    className="flex items-start gap-2.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                    <span>{clause}</span>
                  </div>
                ))}
              </div>

              {/* Deterrence or Reassurance Callouts */}
              {article.deterrenceNote && (
                <div className="px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-800/60 text-[11px] sm:text-xs font-bold text-amber-950 dark:text-amber-200 leading-relaxed flex items-start gap-2">
                  <Cpu className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>{article.deterrenceNote}</span>
                </div>
              )}

              {article.reassuranceNote && (
                <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300/80 dark:border-emerald-800/60 text-[11px] sm:text-xs font-bold text-emerald-950 dark:text-emerald-200 leading-relaxed flex items-start gap-2">
                  <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{article.reassuranceNote}</span>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Official Document Bottom Seal */}
      <div className="px-5 sm:px-8 py-4 bg-slate-50 dark:bg-slate-900/90 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-400">
        <span className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-black">
          <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          اعتماد رسمي: منصة Easy English — مستر محمد رضوان
        </span>
        <span className="font-mono text-[10px]">
          PROTECTED BY HARDWARE SERIAL AUDIT &amp; ZERO-KNOWLEDGE ENCRYPTION
        </span>
      </div>
    </div>
  );
}
