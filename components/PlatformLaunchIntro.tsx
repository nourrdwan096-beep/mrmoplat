'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import {
  Volume2,
  VolumeX,
  ArrowLeft,
  Sparkles,
  Award,
  BookOpenCheck,
  GraduationCap,
} from 'lucide-react';
import {
  isIntroSoundMuted,
  setIntroSoundMuted,
  primeIntroAudio,
  playIntroChime,
} from '@/lib/introSoundEngine';

const SESSION_PLAYED_KEY = 'mr_radwan_intro_played';

type IntroPhase = 'checking' | 'active' | 'exiting' | 'done';

interface IntroChapter {
  id: string;
  enTitle: string;
  arHeadline: string;
  arSub: string;
  minPct: number;
}

const INTRO_CHAPTERS: IntroChapter[] = [
  {
    id: 'foundation',
    enTitle: 'ENGLISH MASTERY ACADEMY',
    arHeadline: 'تعليم اللغة الإنجليزية برؤية عصرية متكاملة',
    arSub: 'تأسيس متين في القواعد والمفردات والترجمة بخطوات واضحة ومرتبة',
    minPct: 0,
  },
  {
    id: 'curriculum',
    enTitle: 'THANAWEYA AMMA & AZHAR',
    arHeadline: 'الثانوية العامة والأزهرية بمستوى احترافي',
    arSub: 'محاضرات تفاعلية، بنوك أسئلة ذكية، خرائط ذهنية ومتابعة مستمرة',
    minPct: 35,
  },
  {
    id: 'legacy',
    enTitle: 'SINCE 2005 · 21+ YEARS OF EXCELLENCE',
    arHeadline: 'أكثر من ٢١ عاماً من الخبرة وصناعة الأوائل',
    arSub: 'مع مستر محمد رضوان — كل ما تحتاجه للتفوق في مكان واحد',
    minPct: 70,
  },
];

const JOURNEY_PILLARS = [
  { id: 'grammar', labelEn: 'Grammar', labelAr: 'القواعد', threshold: 15 },
  { id: 'vocab', labelEn: 'Vocabulary', labelAr: 'المفردات', threshold: 40 },
  { id: 'skills', labelEn: 'Translation', labelAr: 'الفهم والترجمة', threshold: 65 },
  { id: 'exams', labelEn: 'Exams', labelAr: 'الاختبارات', threshold: 88 },
];

export default function PlatformLaunchIntro() {
  const [phase, setPhase] = useState<IntroPhase>('checking');
  const [progress, setProgress] = useState(0);
  const [logoError, setLogoError] = useState(false);
  const [teacherImgError, setTeacherImgError] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [soundPlayed, setSoundPlayed] = useState(false);
  const [awaitingGesture, setAwaitingGesture] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  const chimeFiredRef = useRef(false);
  const soundPlayedRef = useRef(false);
  const mutedRef = useRef(false);
  const animFrameRef = useRef<number | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<IntroPhase>('checking');

  const markSessionPlayed = useCallback(() => {
    try {
      sessionStorage.setItem(SESSION_PLAYED_KEY, '1');
    } catch {}
  }, []);

  const triggerChimeOnce = useCallback(async (fromGesture = false) => {
    if (mutedRef.current || soundPlayedRef.current) return false;
    const played = await playIntroChime(fromGesture);
    if (played) {
      soundPlayedRef.current = true;
      setSoundPlayed(true);
      setAwaitingGesture(false);
      return true;
    }
    if (!fromGesture) {
      setAwaitingGesture(true);
    }
    return false;
  }, []);

  const dismissIntro = useCallback(() => {
    if (phaseRef.current === 'exiting' || phaseRef.current === 'done') return;
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    markSessionPlayed();
    phaseRef.current = 'exiting';
    setPhase('exiting');
    exitTimerRef.current = setTimeout(() => {
      phaseRef.current = 'done';
      setPhase('done');
    }, 450);
  }, [markSessionPlayed]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      if (sessionStorage.getItem(SESSION_PLAYED_KEY) === '1') {
        phaseRef.current = 'done';
        setPhase('done');
        return;
      }
    } catch {}

    const initialMuted = isIntroSoundMuted();
    mutedRef.current = initialMuted;
    setIsMuted(initialMuted);

    const standalone =
      window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;

    phaseRef.current = 'active';
    setPhase('active');
    markSessionPlayed();

    if (!initialMuted) {
      primeIntroAudio().then((unlocked) => {
        if (!unlocked) {
          setAwaitingGesture(true);
        }
      });
    }

    const handleFirstGesture = (ev?: Event) => {
      if (ev instanceof KeyboardEvent && ev.key === 'Escape') {
        dismissIntro();
        return;
      }
      if (mutedRef.current || soundPlayedRef.current) return;
      if (phaseRef.current === 'done') return;
      triggerChimeOnce(true);
    };

    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });

    const totalDurationMs = reducedMotion ? 900 : 3200;
    const startTime = performance.now();

    const step = (now: number) => {
      if (phaseRef.current !== 'active') return;
      const elapsed = now - startTime;
      const rawT = Math.min(1, elapsed / totalDurationMs);

      const eased =
        rawT < 0.25
          ? (rawT / 0.25) * 0.3
          : rawT < 0.78
          ? 0.3 + ((rawT - 0.25) / 0.53) * 0.52
          : 0.82 + Math.pow((rawT - 0.78) / 0.22, 0.85) * 0.18;

      const pct = Math.min(100, Math.round(eased * 100));
      setProgress(pct);

      if (pct >= 90 && !chimeFiredRef.current) {
        chimeFiredRef.current = true;
        triggerChimeOnce(false);
      }

      if (rawT < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        setProgress(100);
        if (!chimeFiredRef.current) {
          chimeFiredRef.current = true;
          triggerChimeOnce(false);
        }
        exitTimerRef.current = setTimeout(() => {
          dismissIntro();
        }, reducedMotion ? 200 : 520);
      }
    };

    animFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [dismissIntro, markSessionPlayed, triggerChimeOnce]);

  const handleToggleSound = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isMuted) {
      mutedRef.current = false;
      setIsMuted(false);
      setIntroSoundMuted(false);
      soundPlayedRef.current = false;
      await triggerChimeOnce(true);
    } else if (!soundPlayed && awaitingGesture) {
      await triggerChimeOnce(true);
    } else {
      mutedRef.current = true;
      setIsMuted(true);
      setIntroSoundMuted(true);
    }
  };

  const handleEnterNow = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!mutedRef.current && !soundPlayedRef.current) {
      triggerChimeOnce(true);
    }
    dismissIntro();
  };

  if (phase === 'checking' || phase === 'done') {
    return null;
  }

  const activeChapter =
    [...INTRO_CHAPTERS].reverse().find((c) => progress >= c.minPct) || INTRO_CHAPTERS[0];

  const ringRadius = 82;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - progress / 100);

  return (
    <AnimatePresence>
      {(phase === 'active' || phase === 'exiting') && (
        <motion.div
          key="platform-launch-intro"
          role="dialog"
          aria-modal="true"
          aria-label="شاشة افتتاح منصة Easy English مع مستر محمد رضوان"
          aria-live="polite"
          dir="rtl"
          onClick={() => {
            if (!mutedRef.current && !soundPlayedRef.current) {
              triggerChimeOnce(true);
            }
          }}
          initial={{ opacity: 0 }}
          animate={
            phase === 'exiting'
              ? { opacity: 0, scale: 1.03, filter: 'blur(8px)' }
              : { opacity: 1, scale: 1, filter: 'blur(0px)' }
          }
          transition={{ duration: phase === 'exiting' ? 0.44 : 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[99999] flex flex-col justify-between bg-[#fafbfe] dark:bg-slate-950 text-slate-900 dark:text-slate-100 select-none overflow-hidden print:hidden px-5 py-5 sm:px-10 sm:py-7"
        >
          {/* Ambient Multi-Layer Light Aurora Backdrop (Luminous Light Mode First) */}
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
            <motion.div
              initial={{ opacity: 0.5, scale: 0.92 }}
              animate={{ opacity: 0.9, scale: 1.06 }}
              transition={{ duration: 3.2, ease: 'easeOut' }}
              className="absolute -top-[22%] left-1/2 -translate-x-1/2 w-[920px] h-[540px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.16),rgba(139,92,246,0.08)_45%,transparent_75%)] dark:bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.22),rgba(139,92,246,0.14)_45%,transparent_75%)] blur-2xl"
            />
            <div className="absolute -bottom-[28%] right-[-10%] w-[680px] h-[460px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(245,158,11,0.12),transparent_70%)] dark:bg-[radial-gradient(ellipse_at_center,rgba(245,158,11,0.1),transparent_70%)] blur-3xl" />
            <div className="absolute inset-0 opacity-45 dark:opacity-20 bg-[radial-gradient(rgba(15,23,42,0.08)_1px,transparent_1px)] dark:bg-[radial-gradient(rgba(226,232,240,0.08)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:radial-gradient(ellipse_at_center,black_25%,transparent_78%)]" />
          </div>

          {/* Top Bar: Minimal Sound Toggle + Immediate Enter Button */}
          <div className="relative z-20 max-w-5xl w-full mx-auto flex items-center justify-between gap-4 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              className="min-h-[44px] px-4 py-2 rounded-full border border-slate-200/90 dark:border-slate-800 bg-white/85 dark:bg-slate-900/80 backdrop-blur-md text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500/60 transition-all flex items-center gap-2 shadow-sm active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={isMuted ? 'تفعيل صوت الترحيب' : 'كتم نغمة الترحيب'}
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>النغمة مكتومة</span>
                </>
              ) : awaitingGesture && !soundPlayed ? (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>تفعيل الصوت</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{soundPlayed ? 'كتم الصوت' : 'الصوت مفعّل'}</span>
                </>
              )}
            </button>

            <div className="hidden sm:flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{isStandalone ? 'تطبيق Easy English المثبّت' : 'منصة Easy English الرسمية'}</span>
            </div>

            <button
              type="button"
              onClick={handleEnterNow}
              className="min-h-[44px] px-5 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-emerald-700 dark:hover:bg-emerald-400 text-xs sm:text-sm font-black transition-all flex items-center gap-2 shadow-md active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>دخول المنصة</span>
              <ArrowLeft className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Center Cinematic Stage (Unboxed, Fluid, Editorial Hierarchy) */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center max-w-4xl w-full mx-auto text-center gap-6 sm:gap-8 py-4">
            {/* Horizontal Architectural Flare Line Behind Crest */}
            <div className="relative w-full flex items-center justify-center">
              <motion.div
                aria-hidden="true"
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                className="hidden sm:block absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-emerald-500/35 to-transparent"
              />

              {/* Dual-Aperture Crest: Orbital Progress Ring + Logo + Teacher Mini Emblem */}
              <motion.div
                initial={{ opacity: 0, scale: 0.86 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="relative flex items-center justify-center w-44 h-44 sm:w-52 sm:h-52"
              >
                {/* Soft radial halo */}
                <div
                  aria-hidden="true"
                  className="absolute inset-4 rounded-full bg-gradient-to-tr from-emerald-500/20 via-teal-400/15 to-amber-400/20 blur-2xl"
                />

                {/* Outer rotating architectural ring */}
                <motion.div
                  aria-hidden="true"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 16, repeat: Infinity, ease: 'linear' }}
                  className="absolute inset-0 rounded-full border border-dashed border-emerald-500/35 dark:border-emerald-400/30"
                />

                {/* Counter-rotating subtle accent arc */}
                <motion.div
                  aria-hidden="true"
                  animate={{ rotate: -360 }}
                  transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
                  className="absolute inset-3 rounded-full border border-slate-300/60 dark:border-slate-700/60"
                />

                {/* Precision Progress SVG Ring */}
                <svg
                  className="w-full h-full -rotate-90 transform"
                  viewBox="0 0 196 196"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="introHeroArc" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#059669" />
                      <stop offset="50%" stopColor="#0d9488" />
                      <stop offset="100%" stopColor="#f59e0b" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="98"
                    cy="98"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    className="text-slate-200/80 dark:text-slate-800/80"
                  />
                  <circle
                    cx="98"
                    cy="98"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#introHeroArc)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                  />
                </svg>

                {/* Center Brand Emblem */}
                <div className="absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-white dark:bg-slate-900 border-4 border-white dark:border-slate-800 shadow-[0_18px_50px_rgba(5,150,105,0.22)] flex items-center justify-center">
                  {!logoError ? (
                    <Image
                      src="/logo.png"
                      alt="شعار منصة Easy English مع مستر محمد رضوان"
                      fill
                      priority
                      referrerPolicy="no-referrer"
                      onError={() => setLogoError(true)}
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-emerald-600 to-teal-700 flex items-center justify-center">
                      <span className="text-3xl font-black text-white tracking-wider">MR</span>
                    </div>
                  )}
                </div>

                {/* Floating Teacher Portrait Medallion (Bottom-Start edge of ring) */}
                {!teacherImgError && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.7 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.25, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute bottom-2 left-2 sm:bottom-3 sm:left-3 w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden border-[3px] border-white dark:border-slate-900 shadow-lg bg-slate-100 dark:bg-slate-800"
                  >
                    <Image
                      src="/master-image.png"
                      alt="مستر محمد رضوان"
                      fill
                      sizes="56px"
                      referrerPolicy="no-referrer"
                      onError={() => setTeacherImgError(true)}
                      className="object-cover object-top"
                    />
                  </motion.div>
                )}
              </motion.div>
            </div>

            {/* Hero Kinetic Brand Title (Completely Open Canvas — Zero Box Clutter) */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-2.5 max-w-2xl px-2"
            >
              <div
                dir="ltr"
                className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight text-slate-900 dark:text-white leading-none"
              >
                <span className="bg-gradient-to-r from-emerald-600 via-teal-600 to-violet-600 dark:from-emerald-400 dark:via-teal-300 dark:to-violet-400 bg-clip-text text-transparent">
                  Easy English
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-800 dark:text-slate-100 leading-snug text-balance">
                مع مستر محمد رضوان
              </h1>
            </motion.div>

            {/* Choreographed Open-Stage Narrative Chapter (Replaces Old Boxy Tips Square) */}
            <div className="min-h-[82px] sm:min-h-[88px] flex items-center justify-center max-w-xl w-full px-2">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeChapter.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-1.5 text-center"
                >
                  <p
                    dir="ltr"
                    className="text-[11px] sm:text-xs font-mono font-bold tracking-widest text-emerald-700 dark:text-emerald-400"
                  >
                    {activeChapter.enTitle}
                  </p>
                  <p className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white">
                    {activeChapter.arHeadline}
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-relaxed">
                    {activeChapter.arSub}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Clean Architectural Journey Milestones (Zero Pill Clutter) */}
            <div className="w-full max-w-2xl grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
              {JOURNEY_PILLARS.map((item, idx) => {
                const active = progress >= item.threshold;
                const Icon =
                  idx === 0
                    ? BookOpenCheck
                    : idx === 1
                    ? Sparkles
                    : idx === 2
                    ? GraduationCap
                    : Award;
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col items-center gap-1 pt-2 transition-all duration-300 ${
                      active
                        ? 'text-slate-900 dark:text-white opacity-100'
                        : 'text-slate-400 dark:text-slate-600 opacity-65'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold" dir="ltr">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                          active
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-600'
                        }`}
                      />
                      <span>{item.labelEn}</span>
                    </div>
                    <span className="text-[11px] font-bold">{item.labelAr}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Horizon Progress Beam + Mandatory Signature */}
          <div className="relative z-20 max-w-4xl w-full mx-auto space-y-3 shrink-0">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 px-0.5">
                <span>
                  {progress < 100 ? 'جاري تهيئة بيئة التعلم...' : 'جاهز للانطلاق ✓'}
                </span>
                <span
                  dir="ltr"
                  className="font-mono font-black tabular-nums text-emerald-700 dark:text-emerald-400 text-sm"
                >
                  {progress}%
                </span>
              </div>
              <div className="relative h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full w-full rounded-full bg-gradient-to-l from-emerald-500 via-teal-500 to-amber-500 origin-right transition-transform duration-75 ease-out"
                  style={{ transform: `scaleX(${progress / 100})` }}
                />
              </div>
            </div>

            <p className="text-center text-[11px] sm:text-xs font-bold text-slate-400 dark:text-slate-500">
              Built With Developer &amp; Designer NOUR M. EL-SAIED 💚 💚
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
