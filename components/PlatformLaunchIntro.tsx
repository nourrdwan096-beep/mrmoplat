'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import {
  Volume2,
  VolumeX,
  ChevronLeft,
  BookOpen,
  CheckCircle2,
  Languages,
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

interface EnglishSpotlight {
  phrase: string;
  phonetic: string;
  category: string;
  arabicMeaning: string;
  usageNote: string;
}

const ENGLISH_SPOTLIGHTS: EnglishSpotlight[] = [
  {
    phrase: 'Practice makes perfection',
    phonetic: '/ˈpræktɪs meɪks pəˈfekʃən/',
    category: 'Fluency & Mastery',
    arabicMeaning: 'الممارسة المستمرة تصنع الإتقان والتفوق',
    usageNote: 'Ideal opening expression for persuasive essays & study reflections',
  },
  {
    phrase: 'Every cloud has a silver lining',
    phonetic: '/ˈevri klaʊd hæz ə ˈsɪlvə ˈlaɪnɪŋ/',
    category: 'Exam Idioms',
    arabicMeaning: 'في كل محنة منحة خفية وبداية لنجاح جديد',
    usageNote: 'Frequently tested in Thanaweya Amma comprehension & idiom questions',
  },
  {
    phrase: 'Actions speak louder than words',
    phonetic: '/ˈækʃənz spiːk ˈlaʊdə ðæn wɜːdz/',
    category: 'Proverbs & Usage',
    arabicMeaning: 'الأفعال والإنجازات أبلغ أثراً من الأقوال',
    usageNote: 'Classic proverb used in formal translation & paragraph conclusions',
  },
  {
    phrase: 'A blessing in disguise',
    phonetic: '/ə ˈblesɪŋ ɪn dɪsˈɡaɪz/',
    category: 'Essential Expressions',
    arabicMeaning: 'أمر يبدو صعباً في ظاهره لكنه يحمل خيراً كبيراً',
    usageNote: 'Common collocation in narrative passages and vocabulary MCQs',
  },
  {
    phrase: 'Where there is a will, there is a way',
    phonetic: '/weə ðeər ɪz ə wɪl ðeər ɪz ə weɪ/',
    category: 'Study Mindset',
    arabicMeaning: 'حيثما توجد الإرادة القوية يُفتح طريق التفوق',
    usageNote: 'High-impact closing line for English essay writing tasks',
  },
  {
    phrase: 'Knowledge is power',
    phonetic: '/ˈnɒlɪdʒ ɪz ˈpaʊər/',
    category: 'Core Vocabulary',
    arabicMeaning: 'المعرفة الحقيقية هي مصدر القوة والتفوق',
    usageNote: 'Note: "Knowledge" is an uncountable noun taking a singular verb',
  },
];

const CURRICULUM_NODES = [
  { id: 'grammar', en: 'Grammar', ar: 'القواعد', threshold: 18 },
  { id: 'vocab', en: 'Vocabulary', ar: 'المفردات', threshold: 42 },
  { id: 'reading', en: 'Comprehension', ar: 'الفهم والترجمة', threshold: 68 },
  { id: 'exams', en: 'Exams', ar: 'المراجعات', threshold: 90 },
];

export default function PlatformLaunchIntro() {
  const [phase, setPhase] = useState<IntroPhase>('checking');
  const [progress, setProgress] = useState(0);
  const [logoError, setLogoError] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [soundPlayed, setSoundPlayed] = useState(false);
  const [awaitingGesture, setAwaitingGesture] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [spotlightIndex, setSpotlightIndex] = useState(0);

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
    }, 420);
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

    // Pick a rotating English expression on each launch
    try {
      const idxKey = 'mr_radwan_intro_phrase_idx';
      const lastIdx = Number(localStorage.getItem(idxKey) ?? -1);
      const nextIdx = (Number.isFinite(lastIdx) ? lastIdx + 1 : 0) % ENGLISH_SPOTLIGHTS.length;
      localStorage.setItem(idxKey, String(nextIdx));
      setSpotlightIndex(nextIdx);
    } catch {
      setSpotlightIndex(0);
    }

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

    const totalDurationMs = reducedMotion ? 900 : 3350;
    const startTime = performance.now();

    const step = (now: number) => {
      if (phaseRef.current !== 'active') return;
      const elapsed = now - startTime;
      const rawT = Math.min(1, elapsed / totalDurationMs);

      const eased =
        rawT < 0.3
          ? (rawT / 0.3) * 0.34
          : rawT < 0.78
          ? 0.34 + ((rawT - 0.3) / 0.48) * 0.48
          : 0.82 + Math.pow((rawT - 0.78) / 0.22, 0.85) * 0.18;

      const pct = Math.min(100, Math.round(eased * 100));
      setProgress(pct);

      // Single gentle notification chime as launch finishes
      if (pct >= 92 && !chimeFiredRef.current) {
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
        }, reducedMotion ? 220 : 580);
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

  const handleSkip = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!mutedRef.current && !soundPlayedRef.current) {
      triggerChimeOnce(true);
    }
    dismissIntro();
  };

  if (phase === 'checking' || phase === 'done') {
    return null;
  }

  const ringRadius = 74;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - progress / 100);

  const stageLabel =
    progress < 25
      ? { en: 'Grammar & Structure', ar: 'تأسيس القواعد والأزمنة' }
      : progress < 50
      ? { en: 'Vocabulary & Idioms', ar: 'المفردات والتعبيرات اللغوية' }
      : progress < 75
      ? { en: 'Comprehension & Translation', ar: 'مهارات الفهم والترجمة' }
      : progress < 95
      ? { en: 'Literature & Final Exams', ar: 'القصة والمراجعات النهائية' }
      : { en: 'Ready to Master English!', ar: 'جاهز لإتقان الإنجليزية' };

  const activeSpotlight = ENGLISH_SPOTLIGHTS[spotlightIndex] || ENGLISH_SPOTLIGHTS[0];

  return (
    <AnimatePresence>
      {(phase === 'active' || phase === 'exiting') && (
        <motion.div
          key="platform-launch-intro"
          role="dialog"
          aria-modal="true"
          aria-label="شاشة الترحيب بمنصة مستر محمد رضوان للغة الإنجليزية"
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
              ? { opacity: 0, scale: 1.025, filter: 'blur(6px)' }
              : { opacity: 1, scale: 1, filter: 'blur(0px)' }
          }
          transition={{ duration: phase === 'exiting' ? 0.4 : 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[99999] flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 select-none overflow-y-auto print:hidden px-5 py-6 sm:px-8 sm:py-8"
        >
          {/* Ambient radial light */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(16,185,129,0.12),transparent_62%)] dark:bg-[radial-gradient(circle_at_50%_38%,rgba(16,185,129,0.2),transparent_62%)]"
          />

          {/* Architectural hairline grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 opacity-35 dark:opacity-20 bg-[linear-gradient(to_right,rgba(148,163,184,0.14)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.14)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_80%)]"
          />

          {/* Top Bar: Sound control + Skip */}
          <div className="relative z-10 max-w-4xl w-full mx-auto flex items-center justify-between gap-4 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500/60 transition-all flex items-center gap-2.5 shadow-sm active:scale-95 whitespace-nowrap shrink-0"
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
                  <span>تفعيل النغمة</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{soundPlayed ? 'كتم النغمة' : 'نغمة الإشعار مفعّلة'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSkip}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 transition-all flex items-center gap-1.5 shadow-sm active:scale-95 whitespace-nowrap shrink-0"
            >
              <span>تخطي</span>
              <ChevronLeft className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Center Anchor: Brand Emblem, English Learning Curriculum Track & Daily Phrase */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center max-w-2xl w-full mx-auto text-center gap-5 sm:gap-6 py-4">
            {/* Orbital Progress Ring + Logo with clean English phonetic coordinates */}
            <div className="relative flex items-center justify-center">
              {/* Purposeful linguistic corner accents on desktop */}
              <div
                dir="ltr"
                aria-hidden="true"
                className="hidden sm:flex flex-col items-start text-left absolute -left-36 top-6 text-[11px] font-mono text-slate-400 dark:text-slate-500 tracking-wide"
              >
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">Aa — Zz</span>
                <span>/ˈɪŋɡlɪʃ/</span>
              </div>
              <div
                dir="ltr"
                aria-hidden="true"
                className="hidden sm:flex flex-col items-end text-right absolute -right-36 bottom-6 text-[11px] font-mono text-slate-400 dark:text-slate-500 tracking-wide"
              >
                <span className="font-semibold text-teal-600 dark:text-teal-400">CEFR · Mastery</span>
                <span>Grammar · Lexis</span>
              </div>

              <motion.div
                initial={{ opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="relative flex items-center justify-center w-40 h-40 sm:w-44 sm:h-44"
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-4 rounded-full bg-emerald-500/15 dark:bg-emerald-500/20 blur-xl"
                />

                <motion.div
                  aria-hidden="true"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
                  className="absolute inset-0 rounded-full border border-dashed border-emerald-500/35 dark:border-emerald-400/30"
                />

                <svg
                  className="w-full h-full -rotate-90 transform"
                  viewBox="0 0 180 180"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="introRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#10b981" />
                      <stop offset="55%" stopColor="#0d9488" />
                      <stop offset="100%" stopColor="#059669" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="90"
                    cy="90"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4"
                    className="text-slate-200 dark:text-slate-800"
                  />
                  <circle
                    cx="90"
                    cy="90"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#introRingGrad)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                  />
                </svg>

                {/* Platform Logo */}
                <div className="absolute w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-white dark:bg-slate-900 border-2 border-white dark:border-slate-800 shadow-2xl shadow-emerald-500/15 flex items-center justify-center">
                  {!logoError ? (
                    <Image
                      src="/logo.png"
                      alt="شعار منصة مستر محمد رضوان"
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
              </motion.div>
            </div>

            {/* Platform Headline & Unboxed Subject Line */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-2 max-w-xl"
            >
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-black text-slate-900 dark:text-white tracking-tight leading-snug text-balance">
                مرحباً بك في منصة مستر محمد رضوان
              </h1>
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
                <span className="text-emerald-700 dark:text-emerald-400 font-extrabold">Easy English</span>
                <span aria-hidden="true">·</span>
                <span>English Language Mastery</span>
                <span aria-hidden="true">·</span>
                <span>{isStandalone ? 'تطبيق المنصة المثبت' : 'الثانوية العامة والأزهرية'}</span>
              </div>
            </motion.div>

            {/* English Learning Curriculum Progression Nodes (Zero-Pill Unboxed Row) */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1"
            >
              {CURRICULUM_NODES.map((node, idx) => {
                const reached = progress >= node.threshold;
                const nextThreshold = CURRICULUM_NODES[idx + 1]?.threshold ?? 101;
                const isActiveNode = reached && progress < nextThreshold;
                return (
                  <div
                    key={node.id}
                    className={`flex flex-col items-center gap-1 pb-2 border-b-2 transition-colors duration-300 ${
                      isActiveNode
                        ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300'
                        : reached
                        ? 'border-emerald-500/70 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold" dir="ltr">
                      {reached ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <BookOpen className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      )}
                      <span>{node.en}</span>
                    </div>
                    <span className="text-[11px] font-semibold">{node.ar}</span>
                  </div>
                );
              })}
            </motion.div>

            {/* Authentic English Spotlight Card */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-5 py-4 shadow-sm text-center space-y-2"
            >
              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Languages className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>English Expression of the Launch</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                  {activeSpotlight.category}
                </span>
              </div>

              <p
                dir="ltr"
                className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight"
              >
                &ldquo;{activeSpotlight.phrase}&rdquo;
              </p>

              <p
                dir="ltr"
                className="text-xs font-mono text-slate-400 dark:text-slate-500"
              >
                {activeSpotlight.phonetic}
              </p>

              <p className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 pt-0.5">
                {activeSpotlight.arabicMeaning}
              </p>

              <p
                dir="ltr"
                className="text-[11px] font-medium text-emerald-700/85 dark:text-emerald-400/85 border-t border-slate-100 dark:border-slate-800/80 pt-2"
              >
                {activeSpotlight.usageNote}
              </p>
            </motion.div>

            {/* 0 -> 100% Bilingual Progress Track */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg space-y-2.5"
            >
              <div className="flex items-baseline justify-between gap-4 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <GraduationCap className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-bold truncate">
                    <span dir="ltr" className="text-emerald-700 dark:text-emerald-400">
                      {stageLabel.en}
                    </span>
                    <span className="text-slate-400" aria-hidden="true">—</span>
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      {stageLabel.ar}
                    </span>
                  </div>
                </div>
                <span
                  dir="ltr"
                  className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0"
                >
                  {progress}%
                </span>
              </div>

              <div className="relative h-2 w-full rounded-full bg-slate-200/90 dark:bg-slate-800/90 overflow-hidden">
                <div
                  className="h-full w-full rounded-full bg-gradient-to-l from-emerald-500 via-teal-500 to-emerald-600 origin-right transition-transform duration-75 ease-out"
                  style={{ transform: `scaleX(${progress / 100})` }}
                />
              </div>
            </motion.div>
          </div>

          {/* Quiet Footer Signature */}
          <div className="relative z-10 text-center shrink-0 pt-2">
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500">
              Built With Developer &amp; Designer NOUR M. EL-SAIED 💚 💚
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
