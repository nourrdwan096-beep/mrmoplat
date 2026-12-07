'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import FormalTermsDocument from '@/components/FormalTermsDocument';
import { PLATFORM_POLICIES_DATA, PLATFORM_TERMS_VERSION } from '@/lib/policiesData';
import { secureRandomInt } from '@/lib/cryptoRandom';
import {
  ShieldCheck,
  CheckCircle2,
  Printer,
  Share2,
  AlertTriangle,
  BadgeCheck,
  ArrowRight,
  UserPlus,
  FileText,
  Lock,
  Smartphone,
  Layers,
  ShieldBan,
  PhoneCall,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Fingerprint,
  Scale,
} from 'lucide-react';

export default function PoliciesPage() {
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedToast, setCopiedToast] = useState(false);

  // Interactive Digital Signature State
  const [studentSignName, setStudentSignName] = useState('');
  const [isSigned, setIsSigned] = useState(false);
  const [signedTimestamp, setSignedTimestamp] = useState<string | null>(null);
  const [certificateCode, setCertificateCode] = useState<string | null>(null);

  // FAQ Expand state
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  const categories = [
    { id: 'all', label: 'كافة المواد والبنود' },
    { id: 'الأمان وتوثيق السيريال', label: '🔒 السيريال والأمان' },
    { id: 'حماية بيانات الطلاب', label: '🛡️ حماية بيانات الطالب' },
    { id: 'الأجهزة والكورسات', label: '📱 الأجهزة والكورسات' },
    { id: 'حماية المحتوى والملكية', label: '⚖️ الملكية ومنع التسريب' },
    { id: 'النزاهة والانضباط الأكاديمي', label: '📝 الامتحانات والانضباط' },
    { id: 'العقوبات والإجراءات القانونية', label: '🚫 العقوبات والحظر' },
  ];

  const filteredPolicies = PLATFORM_POLICIES_DATA.filter((policy) => {
    const matchesCategory = activeCategory === 'all' || policy.category === activeCategory;
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      policy.title.toLowerCase().includes(q) ||
      policy.summary.toLowerCase().includes(q) ||
      policy.clauses.some((c) => c.toLowerCase().includes(q)) ||
      policy.articleNumber.toLowerCase().includes(q) ||
      (policy.deterrenceNote || '').toLowerCase().includes(q) ||
      (policy.reassuranceNote || '').toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const handlePrint = () => {
    window.print();
  };

  const handleShare = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopiedToast(true);
      setTimeout(() => setCopiedToast(false), 2500);
    }
  };

  const handleSignCertificate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentSignName.trim()) return;
    const now = new Date();
    const formatted = now.toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const code = 'RADWAN-TERMS-' + secureRandomInt(100000, 999999);
    setSignedTimestamp(formatted);
    setCertificateCode(code);
    setIsSigned(true);
  };

  const faqs = [
    {
      q: 'هل يتم تحصيل أي مبالغ مالية أو تفعيل اشتراكات مدفوعة عبر الموقع حالياً؟',
      a: 'كلا، باب الاشتراكات المالية مغلق حالياً على المنصة، ويُمنع منعاً باتاً إرسال أو تحويل أي مبالغ مالية إلى أي محافظ إلكترونية أو حسابات خارجية. لأي استفسار حول نظام المتابعة أو الكورسات المتاحة يرجى التواصل مباشرة مع مستر محمد رضوان.',
    },
    {
      q: 'ما المقصود بتتبع السيريال الرقمي للجهاز؟ وهل يشكل ذلك خطراً على ملفاتي الخاصة؟',
      a: 'لا يشكل أي خطر على الإطلاق! السيريال الرقمي هو معرّف رياضي مشفر خاص بجلسة المنصة لتوحيد جهازك ومنع مشاركة الحسابات أو تسريب الفيديوهات، ولا يستطيع المتصفح أو المنصة نهائياً الوصول إلى صورك، ملفاتك، جهات اتصالك، أو أي بيانات شخصية داخل هاتفك أو حاسوبك.',
    },
    {
      q: 'كيف تحمي المنصة بياناتي الشخصية ورقم هاتفي وكلمة مروري من التسريب؟',
      a: 'تُشفّر كلمات المرور بتشفير أحادي الاتجاه (Zero-Knowledge Hashing) بحيث لا يستطيع أحد — ولا حتى إدارة المنصة — الاطلاع عليها أو فكها، وتُخفى أرقام الهواتف والبريد الإلكتروني عن أي استعلامات غير مصرح بها لمنع أي تسريب لبيانات الطلاب.',
    },
    {
      q: 'ماذا يحدث إذا حاولت فتح الكورس من جهاز إضافي بعد اكتمال العدد المسموح؟',
      a: 'يحدد المعلم لكل كورس عدد الأجهزة المسموحة لمشاهدته (غالباً 3 أجهزة بشكل افتراضي)، مع تثبيت جهاز التفعيل كجهاز أساسي. كما أن فتح الكورس من متصفحات مختلفة على نفس الجهاز يُحتسب كجهاز واحد فقط. أما محاولة المشاهدة من جهاز يتجاوز الحد المقرر للكورس فستُرفض تلقائياً.',
    },
    {
      q: 'هل يمكن لأكثر من أخ أو فرد من الأسرة التسجيل من نفس الجهاز أو التابلت؟',
      a: 'نعم، تتيح المنصة استخدام الجهاز المشترك بين أفراد الأسرة الواحدة، بشرط أن يُنشئ كل طالب حسابه الخاص بصورته الشخصية ورقم هاتفه المستقل، مع مراجعة الطلبات من قِبل الإدارة.',
    },
    {
      q: 'ما هي مدة مراجعة الحساب وكيف يصلني إشعار القبول؟',
      a: 'تتم مراجعة البيانات وصورة الهوية بواسطة المعلم في غضون 48 ساعة كحد أقصى. ننصح بتثبيت تطبيق المنصة وتفعيل الإشعارات ليصلك تنبيه فوري بالقبول حتى عندما يكون التطبيق مغلقاً، بالإضافة إلى رسالة التفعيل المرسلة عبر SMS.',
    },
    {
      q: 'ما عقوبة محاولة تسجيل الشاشة أو تسريب فيديوهات الشرح أو الامتحانات؟',
      a: 'يتم التعرف الفوري على هوية المسرب وسيريال جهازه عبر العلامات المائية المشفرة وسجل التوثيق، ويُحظر جهاز الطالب وحسابه نهائياً من المنصة مع اتخاذ كافة الإجراءات القانونية والتأديبية الصارمة لحفظ حقوق الملكية الفكرية لمستر محمد رضوان.',
    },
  ];

  return (
    <div
      className="min-h-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300 font-sans selection:bg-emerald-500 selection:text-white"
      dir="rtl"
    >
      {/* Navigation Header */}
      <Navbar />

      {/* Main Official Content */}
      <main className="flex-1 py-8 sm:py-12">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Top Quick Actions Bar */}
          <div className="print:hidden flex flex-wrap items-center justify-between gap-3 mb-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 sm:p-4 rounded-3xl shadow-sm">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white rounded-2xl text-xs sm:text-sm font-black shadow-md active:scale-95 transition-all group"
            >
              <ArrowRight className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
              <span>العودة إلى الصفحة الرئيسية</span>
            </Link>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>مشاركة الوثيقة</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-700 dark:text-emerald-400" />
                <span>طباعة رسمية</span>
              </button>

              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-sm transition-all"
              >
                <UserPlus className="w-4 h-4" />
                <span>إنشاء حساب</span>
              </Link>
            </div>
          </div>

          {/* Executive Hero Header */}
          <div className="relative bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white rounded-3xl sm:rounded-[2.25rem] p-6 sm:p-10 border border-slate-800 dark:border-emerald-500/20 shadow-2xl overflow-hidden mb-8">
            <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-emerald-300 shadow-inner">
                    <Scale className="w-8 h-8" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="bg-emerald-400/20 text-emerald-300 border border-emerald-400/30 text-[10px] sm:text-xs font-black px-2.5 py-0.5 rounded-full">
                        الوثيقة القانونية والأكاديمية المعتمدة
                      </span>
                      <span className="text-[11px] font-mono text-slate-300 font-bold">
                        {PLATFORM_TERMS_VERSION}
                      </span>
                    </div>
                    <h2 className="text-sm sm:text-base font-black text-white mt-1">
                      منصة Easy English مع مستر محمد رضوان • جميع المراحل الدراسية
                    </h2>
                  </div>
                </div>

                <div className="hidden md:flex items-center gap-2 text-xs font-bold text-slate-200 bg-white/5 border border-white/10 px-4 py-2 rounded-2xl">
                  <Fingerprint className="w-4 h-4 text-emerald-400" />
                  <span>سيريال موثّق + حماية كاملة لبيانات الطالب</span>
                </div>
              </div>

              <div className="space-y-3 max-w-3xl">
                <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight">
                  شروط السياسات والاستخدام
                </h1>
                <p className="text-xs sm:text-sm md:text-base text-slate-300 font-medium leading-relaxed">
                  وثيقة رسمية ملزمة تنظم حقوق الملكية الفكرية، وتتبع السيريال الرقمي للأجهزة لمنع تسريب المحتوى، وفي المقابل تضمن للطلاب حماية قصوى لبياناتهم الشخصية وكلمات مرورهم من أي تسريب أو وصول غير مصرح به.
                </p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-1">
                <div className="bg-white/5 border border-white/10 p-3 sm:p-4 rounded-2xl backdrop-blur-sm space-y-1">
                  <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                    <Fingerprint className="w-4 h-4 text-emerald-400" />
                    <span>تتبع السيريال الرقمي</span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-white">توثيق آلي للجلسة</div>
                  <div className="text-[10px] text-slate-400 font-medium">يربط كل جهاز مسجل بسجل المنصة</div>
                </div>

                <div className="bg-white/5 border border-white/10 p-3 sm:p-4 rounded-2xl backdrop-blur-sm space-y-1">
                  <div className="flex items-center gap-2 text-sky-300 text-xs font-bold">
                    <ShieldCheck className="w-4 h-4 text-sky-400" />
                    <span>حماية بيانات الطلاب</span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-white">تشفير وإخفاء PII</div>
                  <div className="text-[10px] text-slate-400 font-medium">لا وصول لملفاتك أو صورك الخاصة</div>
                </div>

                <div className="bg-white/5 border border-white/10 p-3 sm:p-4 rounded-2xl backdrop-blur-sm space-y-1">
                  <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                    <Lock className="w-4 h-4 text-amber-400" />
                    <span>المشغل المشفر</span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-white">علامة مائية ديناميكية</div>
                  <div className="text-[10px] text-slate-400 font-medium">تتبع فوري لمحاولات التصوير والتسريب</div>
                </div>

                <div className="bg-white/5 border border-white/10 p-3 sm:p-4 rounded-2xl backdrop-blur-sm space-y-1">
                  <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
                    <ShieldBan className="w-4 h-4 text-rose-400" />
                    <span>الحظر والمساءلة</span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-white">حظر عتادي نهائي</div>
                  <div className="text-[10px] text-slate-400 font-medium">وملاحقة قانونية لمسربي المحتوى</div>
                </div>
              </div>
            </div>
          </div>

          {/* Search & Category Filter */}
          <div className="print:hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 mb-8 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-2 md:pb-0 scrollbar-none text-xs font-bold">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-3.5 py-2.5 rounded-2xl whitespace-nowrap transition-all cursor-pointer ${
                      activeCategory === cat.id
                        ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-md font-black'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[260px]">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث في نصوص شروط السياسات والاستخدام..."
                  className="w-full pl-3 pr-9 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <FileText className="w-4 h-4 text-slate-400 absolute right-3 top-3 pointer-events-none" />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute left-3 top-2.5 text-xs text-slate-400 hover:text-slate-600"
                  >
                    مسح
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 font-bold">
              <span>
                عرض {filteredPolicies.length} مادة من إجمالي {PLATFORM_POLICIES_DATA.length} مواد معتمدة
              </span>
              <span className="text-emerald-700 dark:text-emerald-400">
                سارية ومفعلة برمجياً على كافة الحسابات والأجهزة
              </span>
            </div>
          </div>

          {/* Formal White-Paper Charter Document */}
          <div className="mb-10">
            {filteredPolicies.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-12 text-center space-y-3">
                <FileText className="w-12 h-12 text-slate-400 mx-auto" />
                <h3 className="text-lg font-black text-slate-700 dark:text-slate-300">
                  لم يتم العثور على مواد تطابق بحثك
                </h3>
                <p className="text-xs text-slate-500 font-bold">
                  جرّب البحث بكلمات أخرى أو اختر &quot;كافة المواد والبنود&quot; لإعادة العرض بالكامل.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveCategory('all');
                  }}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold"
                >
                  إعادة ضبط الفلتر
                </button>
              </div>
            ) : (
              <FormalTermsDocument mode="full" articles={filteredPolicies} />
            )}
          </div>

          {/* Interactive Digital Signature & Compliance Certificate Generator */}
          <div className="print:hidden bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950 border border-slate-800 text-white rounded-3xl sm:rounded-[2.25rem] p-6 sm:p-10 shadow-2xl relative overflow-hidden mb-10">
            <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-600/10 rounded-full blur-3xl pointer-events-none" />

            <div className="max-w-2xl mx-auto text-center space-y-6 relative z-10">
              <div className="w-16 h-16 rounded-3xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center mx-auto shadow-inner">
                <BadgeCheck className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <h3 className="text-xl sm:text-3xl font-black text-white">
                  إقرار وتوقيع الالتزام بشروط السياسات والاستخدام
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 font-medium leading-relaxed">
                  أدخل اسمك رباعياً لتوليد شهادة إقرار الالتزام بضوابط المنصة وحقوق الملكية الفكرية قبل إتمام التسجيل.
                </p>
              </div>

              {!isSigned ? (
                <form onSubmit={handleSignCertificate} className="space-y-4 max-w-md mx-auto">
                  <input
                    type="text"
                    required
                    value={studentSignName}
                    onChange={(e) => setStudentSignName(e.target.value)}
                    placeholder="اكتب اسم الطالب رباعياً كما هو مسجل..."
                    className="w-full px-4 py-3.5 bg-white/10 border border-white/20 rounded-2xl text-sm font-bold text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-center"
                  />

                  <button
                    type="submit"
                    className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black rounded-2xl text-sm shadow-xl hover:shadow-emerald-500/25 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <BadgeCheck className="w-5 h-5 text-emerald-200" />
                    <span>توقيع شروط الاستخدام وإصدار شهادة الالتزام</span>
                  </button>
                </form>
              ) : (
                <div className="bg-emerald-950/50 border border-emerald-500/40 rounded-3xl p-6 text-right space-y-4 animate-in zoom-in-95 duration-300 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-emerald-500/30 pb-3">
                    <div className="flex items-center gap-2 text-emerald-400 font-black text-sm">
                      <CheckCircle2 className="w-5 h-5" />
                      <span>تم توثيق إقرارك الرقمي بنجاح</span>
                    </div>
                    <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-black">
                      {certificateCode}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-300">
                    <div>
                      <strong className="text-white">اسم الطالب المقر:</strong> {studentSignName}
                    </div>
                    <div>
                      <strong className="text-white">تاريخ وساعة التوقيع:</strong> {signedTimestamp} (بتوقيت القاهرة)
                    </div>
                    <div>
                      <strong className="text-white">الإصدار المعتمد:</strong> {PLATFORM_TERMS_VERSION} — منصة مستر محمد رضوان التعليمية
                    </div>
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                    <Link
                      href="/register"
                      className="w-full sm:w-auto px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black text-center flex items-center justify-center gap-2"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>الانتقال لإنشاء الحساب الآن</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => setIsSigned(false)}
                      className="w-full sm:w-auto px-4 py-3 bg-white/10 hover:bg-white/20 text-slate-300 rounded-xl text-xs font-bold text-center"
                    >
                      إعادة التوقيع باسم آخر
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Frequently Asked Questions (FAQ) Section */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 mb-10 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  الأسئلة الشائعة حول شروط السياسات والاستخدام
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  إجابات رسمية وواضحة تطمئن الطالب وتوضح ضوابط الأمان والاستخدام
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {faqs.map((faq, index) => {
                const isOpen = openFaqIndex === index;
                return (
                  <div
                    key={index}
                    className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-all"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                      className="w-full p-4 text-right flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-emerald-200 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-black flex items-center justify-center shrink-0">
                          {index + 1}
                        </span>
                        {faq.q}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="p-4 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Direct Navigation & Teacher Support Box */}
          <div className="print:hidden bg-gradient-to-r from-emerald-700 to-teal-700 rounded-3xl p-6 sm:p-8 text-white flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl mb-6">
            <div className="space-y-1.5 text-center md:text-right">
              <h3 className="text-xl sm:text-2xl font-black">
                هل لديك استفسار حول الشروط أو مشكلة في التسجيل؟
              </h3>
              <p className="text-xs sm:text-sm text-emerald-100 font-medium">
                تواصل مباشرة مع مستر محمد رضوان أو فريق الدعم الفني عبر الواتساب المعتمد: 01552191172 - 01148553118
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Link
                href="/"
                className="px-6 py-3.5 bg-white text-emerald-800 hover:bg-emerald-50 rounded-2xl text-xs sm:text-sm font-black shadow-lg transition-all flex items-center gap-2"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة للرئيسية</span>
              </Link>

              <a
                href="https://wa.me/201552191172"
                target="_blank"
                rel="noopener noreferrer"
                className="px-6 py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-xs sm:text-sm font-black shadow-lg transition-all flex items-center gap-2"
              >
                <PhoneCall className="w-4 h-4" />
                <span>واتساب الدعم</span>
              </a>
            </div>
          </div>
        </div>
      </main>

      {/* Official Footer with Signature */}
      <Footer />

      {/* Copied Link Toast */}
      {copiedToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[1000] bg-slate-900 text-white px-5 py-2.5 rounded-2xl text-xs font-black shadow-2xl border border-slate-700 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>تم نسخ رابط وثيقة شروط السياسات والاستخدام بنجاح!</span>
        </div>
      )}
    </div>
  );
}
