'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import AnnouncementsBanner from '@/components/AnnouncementsBanner';
import HeroTeacherSection from '@/components/HeroTeacherSection';
import HomeAnnouncementsSection from '@/components/HomeAnnouncementsSection';
import CourseExplorer from '@/components/CourseExplorer';
import WhyChooseUs from '@/components/WhyChooseUs';
import SocialAndContactSection from '@/components/SocialAndContactSection';
import PlatformPoliciesSection from '@/components/PlatformPoliciesSection';
import Footer from '@/components/Footer';
import CourseDetailModal from '@/components/CourseDetailModal';
import ElevatorScroll from '@/components/ElevatorScroll';
import { Course } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { isRunningStandalone } from '@/lib/notificationsService';
import { CheckCircle2, AlertTriangle, Clock, ArrowLeft, ShieldAlert, Sparkles, MessageCircle, LayoutDashboard } from 'lucide-react';
import Link from 'next/link';

export default function HomePage() {
  const router = useRouter();
  const { currentUser, isDeviceBanned, currentRole } = useAuth();

  // When launched directly from an installed Mobile/Desktop PWA icon, auto-open the user's own dashboard
  useEffect(() => {
    if (typeof window === 'undefined' || !currentUser) return;
    if (!isRunningStandalone()) return;
    try {
      if (sessionStorage.getItem('mr_radwan_pwa_routed') === '1') return;
    } catch {}

    let targetPath = '';
    if (currentUser.role === 'teacher' || currentUser.role === 'super_admin') {
      targetPath = '/teacher';
    } else if (currentUser.role === 'assistant') {
      targetPath = '/assistant';
    } else if (currentUser.role === 'student' && currentUser.status === 'active') {
      targetPath = '/student';
    }

    if (targetPath) {
      try {
        sessionStorage.setItem('mr_radwan_pwa_routed', '1');
      } catch {}
      router.replace(targetPath);
    }
  }, [currentUser, router]);

  // Modals state
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [courseModalTab, setCourseModalTab] = useState<'curriculum' | 'enroll'>('curriculum');

  const handleStartRegisterFlow = () => {
    // Navigate directly to the dedicated registration page
    router.push('/register');
  };

  const handleStartLoginFlow = () => {
    // Navigate directly to the dedicated login page
    router.push('/login');
  };

  const handleSelectCourse = (course: Course, initialTab?: 'curriculum' | 'enroll') => {
    setSelectedCourse(course);
    setCourseModalTab(initialTab || 'curriculum');
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300 font-sans selection:bg-violet-500 selection:text-white">
      
      {/* Top Navigation Bar (Theme Switch + Login + Register + Policies Tab) */}
      <Navbar
        onOpenLogin={handleStartLoginFlow}
        onOpenRegister={handleStartRegisterFlow}
      />

      <ElevatorScroll />

      {/* Main Content Sections */}
      <main className="flex-1 relative">
        
        {/* Official Subscriptions Status Notice (Compact & Refined) */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div className="rounded-2xl border border-amber-300/80 dark:border-amber-500/30 bg-amber-50/90 dark:bg-slate-900/85 p-3.5 sm:p-4 shadow-sm backdrop-blur-md">
            <div className="flex flex-col lg:flex-row items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-start sm:items-center gap-3 text-right flex-1 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-slate-900 dark:text-white">
                      تنويه هام: باب الاشتراكات المالية مغلق حالياً
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25 dark:border-rose-500/30">
                      لا يتم استقبال مدفوعات الآن
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                    يرجى عدم إرسال أو تحويل أي مبالغ مالية في الوقت الحالي لحين فتح باب الاشتراك رسمياً. للاستفسار أو متابعة الكورسات، تواصل مباشرة مع مستر محمد رضوان.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full lg:w-auto shrink-0 justify-end">
                <a
                  href="https://wa.me/201552191172?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D9%8B%20%D9%85%D8%B3%D8%AA%D8%B1%20%D9%85%D8%AD%D9%85%D8%AF%D8%8C%20%D8%A3%D9%88%D8%AF%20%D8%A7%D9%84%D8%AA%D9%88%D8%A7%D8%B5%D9%84%20%D9%85%D8%B9%D9%83%D9%85%20%D8%A8%D8%AE%D8%B5%D9%88%D8%B5%20%D9%83%D9%88%D8%B1%D8%B3%D8%A7%D8%AA%20Easy%20English"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition-all flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 text-center"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>تواصل مع المعلم واتساب</span>
                </a>

                <Link
                  href="#courses"
                  className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-amber-100/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-bold text-xs border border-amber-200 dark:border-slate-700 transition-colors text-center shrink-0"
                >
                  <span>الكورسات</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
        
        {/* Prominent Auth CTA for Unauthenticated Users */}
        {!currentUser && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 lg:mt-10 mb-4 z-10 relative">
            <div className="bg-gradient-to-r from-violet-600 to-fuchsia-600 p-1 rounded-3xl shadow-xl">
              <div className="bg-white dark:bg-slate-950 rounded-[22px] p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6 overflow-hidden relative">
                
                {/* Decorative background blobs */}
                <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/10 rounded-full blur-2xl -translate-y-1/2 translate-x-1/2"></div>
                <div className="absolute bottom-0 left-0 w-40 h-40 bg-fuchsia-500/10 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2"></div>

                <div className="flex-1 text-center sm:text-right relative z-10">
                  <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-slate-900 dark:text-white mb-2">
                    ابدأ رحلتك نحو التفوق الآن! 🚀
                  </h2>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-bold max-w-2xl">
                    انضم لآلاف الطلاب في أقوى منصة لتعلم اللغة الإنجليزية. سجل حسابك الجديد في ثوانٍ معدودة.
                  </p>
                </div>
                
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto shrink-0 relative z-10">
                  <button
                    onClick={handleStartLoginFlow}
                    className="w-full sm:w-auto px-8 py-3.5 text-sm font-bold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-900/30 hover:bg-violet-100 dark:hover:bg-violet-900/50 border border-violet-200 dark:border-violet-800 rounded-xl transition-all"
                  >
                    تسجيل الدخول
                  </button>
                  <button
                    onClick={handleStartRegisterFlow}
                    className="w-full sm:w-auto px-8 py-3.5 text-sm font-black text-white bg-gradient-to-l from-violet-600 to-fuchsia-600 hover:from-violet-700 hover:to-fuchsia-700 rounded-xl shadow-lg shadow-violet-500/30 hover:shadow-violet-500/50 transition-all transform hover:-translate-y-0.5"
                  >
                    إنشاء حساب جديد
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Security / Ban Notification Banner */}
        {isDeviceBanned && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
            <div className="bg-red-500/10 border-2 border-red-500/30 text-red-700 dark:text-red-400 p-4 rounded-2xl flex items-center gap-3">
              <ShieldAlert className="w-6 h-6 shrink-0 text-red-600" />
              <div className="flex-1 text-sm font-bold">
                ⚠️ هذا الجهاز محظور أمنياً من قبل إدارة المنصة لمخالفة سياسات التسجيل. لا يمكن تسجيل حساب جديد أو الدخول من هذا الجهاز.
              </div>
            </div>
          </div>
        )}

        {/* Teacher / Assistant Quick Portal Banner */}
        {currentUser && (currentRole === 'teacher' || currentRole === 'super_admin' || currentRole === 'assistant') && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
            <div className="bg-violet-500/10 border-2 border-violet-500/30 text-violet-900 dark:text-violet-200 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <LayoutDashboard className="w-6 h-6 text-violet-600 dark:text-violet-400 shrink-0" />
                <div className="text-sm font-black">
                  {currentRole === 'assistant'
                    ? `مرحباً بك يا ${currentUser.fullName} — حساب المساعد المعتمد نشط وجاهز.`
                    : `مرحباً بك يا مستر محمد رضوان — لوحة الإدارة الشاملة جاهزة.`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.push(currentRole === 'assistant' ? '/assistant' : '/teacher')}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-transform active:scale-95 shrink-0"
              >
                <span>{currentRole === 'assistant' ? 'الدخول لبوابة المساعد' : 'الدخول للوحة المعلم'}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Student Approved Notification Banner */}
        {currentUser && currentRole === 'student' && currentUser.status === 'active' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
            <div className="bg-emerald-500/10 border-2 border-emerald-500/30 text-emerald-800 dark:text-emerald-300 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <div className="text-sm font-black">
                  🎉 تم قبول واعتماد حسابك بنجاح يا {currentUser.fullName}! مرحباً بك في منصة مستر محمد رضوان التعليمية.
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.push('/student')}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-transform active:scale-95 shrink-0"
              >
                الدخول للوحة دراستي
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Student Pending Review Banner */}
        {currentUser && currentUser.status === 'pending_review' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
            <div className="bg-amber-500/10 border-2 border-amber-500/30 text-amber-800 dark:text-amber-300 p-4 rounded-2xl flex items-center gap-3 shadow-sm">
              <Clock className="w-6 h-6 text-amber-600 shrink-0" />
              <div className="text-sm font-bold">
                ⏳ مرحباً {currentUser.fullName}، حسابك قيد المراجعة والتدقيق بواسطة مستر محمد رضوان وسيتم اعتماده خلال 48 ساعة. إذا استغرق وقتاً أطول يمكنك التواصل مع المعلم على 01552191172.
              </div>
            </div>
          </div>
        )}

        {/* 3. Hero / Teacher Bio & Image Card */}
        <HeroTeacherSection onOpenRegister={handleStartRegisterFlow} />

        {/* 3.5. Smart Home Announcements & Top Students Honor Board */}
        <HomeAnnouncementsSection />

        {/* 4. Course Directory with Multi-Filter [١] المرحلة [٢] نوع التعليم [٣] الصف */}
        <CourseExplorer
          onSelectCourse={handleSelectCourse}
          onOpenRegister={handleStartRegisterFlow}
        />

        {/* 5. Why Choose Us (إيه اللي هتستفيده معانا) */}
        <WhyChooseUs />

        {/* 6. Dedicated Platform Policies Section */}
        <PlatformPoliciesSection />

        {/* 7. Social Channels & Direct Contact Methods */}
        <SocialAndContactSection />
      </main>

      {/* 8. Footer with developer signature */}
      <Footer />

      {/* MODALS */}
      {/* Course Details Modal */}
      <CourseDetailModal
        course={selectedCourse}
        initialTab={courseModalTab}
        onClose={() => setSelectedCourse(null)}
        onOpenRegister={handleStartRegisterFlow}
      />
    </div>
  );
}
