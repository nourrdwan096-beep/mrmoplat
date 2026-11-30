'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { Volume2, VolumeX, ChevronLeft, Sparkles } from 'lucide-react';
import {
  isIntroSoundMuted,
  setIntroSoundMuted,
  primeIntroAudio,
  playIntroChime,
  playSubtleMilestoneTick,
} from '@/lib/introSoundEngine';

const SESSION_PLAYED_KEY = 'mr_radwan_intro_played';

type IntroPhase = 'checking' | 'active' | 'exiting' | 'done';

export default function PlatformLaunchIntro() {
  const [phase, setPhase] = useState<IntroPhase>('checking');
  const [progress, setProgress] = useState(0);
  const [logoError, setLogoError] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [soundPlayed, setSoundPlayed] = useState(false);
  const [awaitingGesture, setAwaitingGesture] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  const chimeFiredRef = useRef(false);
  const soundPlayedRef = useRef(false);
  const mutedRef = useRef(false);
  const milestoneRef = useRef(0);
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

    // Show once per browser session or standalone PWA launch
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

    // Prime Web Audio immediately on mount
    if (!initialMuted) {
      primeIntroAudio().then((unlocked) => {
        if (!unlocked) {
          setAwaitingGesture(true);
        }
      });
    }

    // Unlock and fire chime seamlessly on the very first tap/key anywhere on screen if browser suspended autoplay
    const handleFirstGesture = () => {
      if (mutedRef.current || soundPlayedRef.current) return;
      if (phaseRef.current === 'done') return;
      triggerChimeOnce(true);
    };

    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });

    const totalDurationMs = reducedMotion ? 800 : 1950;
    const startTime = performance.now();

    const step = (now: number) => {
      if (phaseRef.current !== 'active') return;
      const elapsed = now - startTime;
      const rawT = Math.min(1, elapsed / totalDurationMs);

      // Smooth three-stage realistic loading curve (0 -> 100%)
      const eased =
        rawT < 0.35
          ? (rawT / 0.35) * 0.38
          : rawT < 0.78
          ? 0.38 + ((rawT - 0.35) / 0.43) * 0.46
          : 0.84 + Math.pow((rawT - 0.78) / 0.22, 0.85) * 0.16;

      const pct = Math.min(100, Math.round(eased * 100));
      setProgress(pct);

      // Soft milestone ticks at 35% and 70% if audio context is already unlocked
      if (pct >= 35 && milestoneRef.current < 1) {
        milestoneRef.current = 1;
        playSubtleMilestoneTick(587.33);
      } else if (pct >= 70 && milestoneRef.current < 2) {
        milestoneRef.current = 2;
        playSubtleMilestoneTick(739.99);
      }

      // Trigger signature welcome chime as progress arrives at 90%–100%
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
        // Hold briefly at 100% so user sees completion and hears chime clearly
        exitTimerRef.current = setTimeout(() => {
          dismissIntro();
        }, reducedMotion ? 220 : 520);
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
    } else if (!soundPlayed) {
      // Unblock and play immediately inside user click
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

  // SVG circular progress geometry
  const ringRadius = 74;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - progress / 100);

  const stageCaption =
    progress < 30
      ? 'تهيئة الواجهة التعليمية الذكية...'
      : progress < 65
      ? 'تجهيز الكورسات والمحاضرات التفاعلية...'
      : progress < 95
      ? 'تفعيل البيئة الآمنة والتنبيهات الفورية...'
      : 'جاهز للانطلاق — بالتوفيق دائماً!';

  return (
    <AnimatePresence>
      {(phase === 'active' || phase === 'exiting') && (
        <motion.div
          key="platform-launch-intro"
          role="dialog"
          aria-modal="true"
          aria-label="شاشة الترحيب بمنصة مستر محمد رضوان"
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
          transition={{ duration: phase === 'exiting' ? 0.42 : 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[99999] flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white select-none overflow-hidden print:hidden px-6 py-8 sm:py-10"
        >
          {/* Ambient radial atmospheric light (Light & Dark balanced) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(16,185,129,0.12),transparent_62%)] dark:bg-[radial-gradient(circle_at_50%_40%,rgba(16,185,129,0.2),transparent_62%)]"
          />

          {/* Subtle architectural hairline grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-35 dark:opacity-20 bg-[linear-gradient(to_right,rgba(148,163,184,0.14)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.14)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_80%)]"
          />

          {/* Top Bar: Sound control + Skip */}
          <div className="relative z-10 max-w-4xl w-full mx-auto flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={handleToggleSound}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500/60 transition-all flex items-center gap-2.5 shadow-sm active:scale-95"
              aria-label={isMuted ? 'تفعيل صوت الترحيب' : 'التحكم بصوت الترحيب'}
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>الصوت مكتوم</span>
                </>
              ) : soundPlayed ? (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>نغمة الترحيب</span>
                  <span className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
                    <span className="w-0.5 bg-emerald-500 rounded-full animate-[pulse_0.6s_ease-in-out_infinite] h-2" />
                    <span className="w-0.5 bg-emerald-500 rounded-full animate-[pulse_0.45s_ease-in-out_infinite] h-3.5" />
                    <span className="w-0.5 bg-emerald-500 rounded-full animate-[pulse_0.55s_ease-in-out_infinite] h-2.5" />
                  </span>
                </>
              ) : awaitingGesture ? (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>تشغيل النغمة</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>الصوت جاهز</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSkip}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
            >
              <span>تخطي</span>
              <ChevronLeft className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Center Anchor: Orbital Brand Emblem + Dynamic 0->100 Loader */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center max-w-2xl w-full mx-auto text-center gap-7 sm:gap-8">
            {/* Orbital Progress Ring + Logo */}
            <motion.div
              initial={{ opacity: 0, scale: 0.86 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="relative flex items-center justify-center w-44 h-44 sm:w-48 sm:h-48"
            >
              {/* Soft back halo */}
              <div
                aria-hidden="true"
                className="absolute inset-4 rounded-full bg-emerald-500/15 dark:bg-emerald-500/20 blur-xl"
              />

              {/* Rotating outer orbital arc */}
              <motion.div
                aria-hidden="true"
                animate={{ rotate: 360 }}
                transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-0 rounded-full border border-dashed border-emerald-500/35 dark:border-emerald-400/30"
              />

              {/* Precision Progress SVG Ring synced to 0 -> 100 */}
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

              {/* Center Platform Logo */}
              <div className="absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-white dark:bg-slate-900 border-2 border-white dark:border-slate-800 shadow-2xl shadow-emerald-500/15 flex items-center justify-center">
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

            {/* Headline & Clean Unboxed Metadata */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-2.5 max-w-xl"
            >
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-black text-slate-900 dark:text-white tracking-tight leading-snug text-balance">
                مرحباً بك في منصة مستر محمد رضوان
              </h1>
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
                <span>Easy English</span>
                <span aria-hidden="true">·</span>
                <span>{isStandalone ? 'تشغيل التطبيق المثبت' : 'الثانوية العامة والأزهرية'}</span>
              </div>
            </motion.div>

            {/* 0 -> 100% Dynamic Progress Module */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-md space-y-3"
            >
              <div className="flex items-baseline justify-between gap-4 px-1">
                <span className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 truncate">
                  {progress >= 95 && <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />}
                  <span className="truncate">{stageCaption}</span>
                </span>
                <span
                  dir="ltr"
                  className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0"
                >
                  {progress}%
                </span>
              </div>

              {/* Smooth GPU-composited progress bar */}
              <div className="relative h-2.5 w-full rounded-full bg-slate-200/90 dark:bg-slate-800/90 overflow-hidden">
                <div
                  className="h-full w-full rounded-full bg-gradient-to-l from-emerald-500 via-teal-500 to-emerald-600 origin-right transition-transform duration-75 ease-out"
                  style={{ transform: `scaleX(${progress / 100})` }}
                />
              </div>
            </motion.div>
          </div>

          {/* Quiet Footer Signature */}
          <div className="relative z-10 text-center">
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500">
              Built With Developer &amp; Designer NOUR M. EL-SAIED 💚 💚
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
