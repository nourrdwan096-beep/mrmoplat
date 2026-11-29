'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Volume1,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
  Bookmark,
  BookmarkPlus,
  CheckCircle,
  Trash2,
  ChevronDown,
  ShieldCheck,
  Keyboard,
  Check,
  X,
  Compass,
  Pin,
  Minus,
  Plus,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Copy,
  Volume2 as SpeakerIcon,
  Pencil,
  Search,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  deobfuscateVideoIdentifier,
  unsealVideoTicketPayload,
  formatVideoTime,
  getStudentVideoNotes,
  saveStudentVideoNote,
  deleteStudentVideoNote,
  VideoTimestampNote,
} from '@/lib/videoService';
import { resolveVideoPlaybackTicketServer } from '@/app/actions/dbProxy';

interface SecuredVideoPlayerProps {
  videoIdOrUrl?: string;
  itemId?: string;
  courseId?: string;
  sourceType?: 'internal_secured' | 'direct_youtube';
  studentPhone?: string;
  studentId?: string;
  studentName?: string;
  title?: string;
  durationMinutes?: number;
  onCompleted?: () => void;
}

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
    __mrRadwanYtCallbacks?: Array<() => void>;
  }
}

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT && window.YT.Player) return Promise.resolve();

  return new Promise((resolve) => {
    window.__mrRadwanYtCallbacks = window.__mrRadwanYtCallbacks || [];
    window.__mrRadwanYtCallbacks.push(resolve);

    const existingScript = document.getElementById('yt-iframe-api-script');
    if (!existingScript) {
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevReady === 'function') {
          try {
            prevReady();
          } catch {}
        }
        const queue = window.__mrRadwanYtCallbacks || [];
        window.__mrRadwanYtCallbacks = [];
        queue.forEach((cb) => {
          try {
            cb();
          } catch {}
        });
      };

      const tag = document.createElement('script');
      tag.id = 'yt-iframe-api-script';
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      const firstScriptTag = document.getElementsByTagName('script')[0];
      if (firstScriptTag?.parentNode) {
        firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
      } else {
        document.head.appendChild(tag);
      }
    }
  });
}

export default function SecuredVideoPlayer({
  videoIdOrUrl,
  itemId = 'item_default',
  courseId = 'course_default',
  sourceType = 'internal_secured',
  title = 'محاضرة تعليمية',
  durationMinutes: initialDurationMinutes = 0,
  onCompleted,
}: SecuredVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerWrapperRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const completedFiredRef = useRef<boolean>(false);
  const onCompletedRef = useRef<(() => void) | undefined>(onCompleted);

  useEffect(() => {
    onCompletedRef.current = onCompleted;
  }, [onCompleted]);

  // Playback & Engine State
  const [playerStatus, setPlayerStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [playerError, setPlayerError] = useState<string>('');
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [totalDuration, setTotalDuration] = useState<number>(() =>
    initialDurationMinutes && initialDurationMinutes > 0 ? initialDurationMinutes * 60 : 0
  );
  const [detectedDurationLabel, setDetectedDurationLabel] = useState<string>(() =>
    initialDurationMinutes && initialDurationMinutes > 0 ? formatVideoTime(initialDurationMinutes * 60) : ''
  );
  const [volume, setVolume] = useState<number>(100);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [isWindowBlurred, setIsWindowBlurred] = useState<boolean>(false);
  const [showKeyboardHints, setShowKeyboardHints] = useState<boolean>(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState<boolean>(false);

  // Timeline Hover Scrubber Preview State
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);

  // Notes & Bookmarks State
  const [notes, setNotes] = useState<VideoTimestampNote[]>(() => (itemId ? getStudentVideoNotes(itemId) : []));
  const [notesSearch, setNotesSearch] = useState<string>('');
  const [notesFilterTag, setNotesFilterTag] = useState<string>('all');
  const [isNoteModalOpen, setIsNoteModalOpen] = useState<boolean>(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteTimestamp, setNoteTimestamp] = useState<number>(0);
  const [noteTitle, setNoteTitle] = useState<string>('');
  const [noteContent, setNoteContent] = useState<string>('');
  const [noteTag, setNoteTag] = useState<'important' | 'exam_tip' | 'grammar_rule' | 'review_later' | 'general'>('important');
  const [selectedColor, setSelectedColor] = useState<string>('amber');
  const [noteSuccessToast, setNoteSuccessToast] = useState<boolean>(false);
  const wasPlayingBeforeNoteRef = useRef<boolean>(false);

  // Note Enlargement & Zoom State
  const [enlargedNote, setEnlargedNote] = useState<VideoTimestampNote | null>(null);
  const [noteZoomScale, setNoteZoomScale] = useState<number>(1);
  const [copyToast, setCopyToast] = useState<boolean>(false);

  // Note Jump Confirmation Modal
  const [jumpNotePrompt, setJumpNotePrompt] = useState<VideoTimestampNote | null>(null);

  useEffect(() => {
    setNotes(itemId ? getStudentVideoNotes(itemId) : []);
    completedFiredRef.current = false;
  }, [itemId]);

  // Securely resolve playback ticket on the server & mount Official YouTube IFrame Player API strictly in memory
  useEffect(() => {
    let active = true;
    let pollInterval: NodeJS.Timeout | null = null;

    async function mountSecurePlayer() {
      setPlayerStatus('loading');
      setPlayerError('');
      setIsPlaying(false);
      setCurrentTime(0);

      let ephemeralVideoId = '';

      if (videoIdOrUrl && videoIdOrUrl.trim().length > 0) {
        // Staff preview mode inside Course Builder
        ephemeralVideoId = deobfuscateVideoIdentifier(videoIdOrUrl.trim());
      } else if (courseId && itemId) {
        // Live student mode: fetch short-lived, server-authorized one-time-pad ticket
        const ticket = await resolveVideoPlaybackTicketServer(courseId, itemId);
        if (!active) return;

        if (!ticket.success || !ticket.sealedPayload || !ticket.mask) {
          setPlayerStatus('error');
          setPlayerError(ticket.error || 'تعذر التحقق من صلاحية تشغيل هذا الفيديو.');
          return;
        }

        if (ticket.durationMinutes && ticket.durationMinutes > 0) {
          setTotalDuration((prev) => (prev > 0 ? prev : ticket.durationMinutes! * 60));
          setDetectedDurationLabel((prev) => prev || formatVideoTime(ticket.durationMinutes! * 60));
        }

        ephemeralVideoId = unsealVideoTicketPayload(ticket.sealedPayload, ticket.mask);
      }

      if (!active) return;

      if (!ephemeralVideoId || !/^[a-zA-Z0-9_-]{11}$/.test(ephemeralVideoId)) {
        setPlayerStatus('error');
        setPlayerError('رابط المحاضرة غير صالح أو غير متاح حالياً.');
        return;
      }

      const wrapperEl = playerWrapperRef.current;
      await loadYouTubeIframeApi();
      if (!active || !wrapperEl || !window.YT?.Player) return;

      // Destroy previous instance cleanly (safe under React StrictMode)
      try {
        if (playerRef.current && typeof playerRef.current.destroy === 'function') {
          playerRef.current.destroy();
        }
      } catch {}
      playerRef.current = null;
      wrapperEl.innerHTML = '';

      const hostEl = document.createElement('div');
      hostEl.className = 'w-full h-full';
      wrapperEl.appendChild(hostEl);

      // Optional deep-link start timestamp (?t=120)
      let startSeconds = 0;
      try {
        const tParam = Number(new URLSearchParams(window.location.search).get('t') || '0');
        if (Number.isFinite(tParam) && tParam > 0) startSeconds = Math.floor(tParam);
      } catch {}

      // Keep videoId strictly inside ephemeral constructor call; never save to React state or DOM attributes
      const targetIdForPlayer = ephemeralVideoId;
      ephemeralVideoId = '';

      try {
        const ytPlayer = new window.YT.Player(hostEl, {
          host: 'https://www.youtube-nocookie.com',
          videoId: targetIdForPlayer,
          width: '100%',
          height: '100%',
          playerVars: {
            enablejsapi: 1,
            controls: 0,
            rel: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            playsinline: 1,
            origin: typeof window !== 'undefined' ? window.location.origin : undefined,
            ...(startSeconds > 0 ? { start: startSeconds } : {}),
          },
          events: {
            onReady: (event: any) => {
              if (!active) return;
              try {
                const iframeEl = event.target?.getIframe?.();
                if (iframeEl) {
                  iframeEl.className = 'w-full h-full border-0 pointer-events-none';
                  iframeEl.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                  // Remove redundant explicit URL attributes if any; keep YT runtime intact
                }
                const dur = Number(event.target?.getDuration?.() || 0);
                if (dur > 0) {
                  const exactSec = Math.round(dur);
                  setTotalDuration(exactSec);
                  setDetectedDurationLabel(formatVideoTime(exactSec));
                }
                if (startSeconds > 0) {
                  setCurrentTime(startSeconds);
                }
              } catch {}
              setPlayerStatus('ready');
            },
            onStateChange: (event: any) => {
              if (!active) return;
              const state = event.data;
              if (state === 1) {
                setIsPlaying(true);
                try {
                  const dur = Number(event.target?.getDuration?.() || 0);
                  if (dur > 0) {
                    const exactSec = Math.round(dur);
                    setTotalDuration(exactSec);
                    setDetectedDurationLabel(formatVideoTime(exactSec));
                  }
                } catch {}
              } else if (state === 2) {
                setIsPlaying(false);
              } else if (state === 0) {
                setIsPlaying(false);
                if (!completedFiredRef.current && onCompletedRef.current) {
                  completedFiredRef.current = true;
                  onCompletedRef.current();
                }
              }
            },
            onError: (event: any) => {
              if (!active) return;
              const code = Number(event?.data);
              if (code === 101 || code === 150) {
                setPlayerError('تضمين هذا الفيديو مقيد من إعدادات القناة على يوتيوب — يرجى تفعيل «السماح بالتضمين».');
              } else {
                setPlayerError('تعذر تحميل مشغل الفيديو حالياً. يرجى المحاولة مرة أخرى.');
              }
              setPlayerStatus('error');
            },
          },
        });

        playerRef.current = ytPlayer;

        // Smooth 500ms clock & duration sync directly via official YT.Player JS API
        pollInterval = setInterval(() => {
          if (!active || !playerRef.current) return;
          try {
            if (typeof playerRef.current.getCurrentTime === 'function') {
              const t = Math.floor(Number(playerRef.current.getCurrentTime()) || 0);
              setCurrentTime(t);
            }
            if (typeof playerRef.current.getDuration === 'function') {
              const d = Math.round(Number(playerRef.current.getDuration()) || 0);
              if (d > 0) {
                setTotalDuration(d);
                setDetectedDurationLabel(formatVideoTime(d));
              }
            }
          } catch {}
        }, 500);
      } catch {
        if (active) {
          setPlayerStatus('error');
          setPlayerError('تعذر تهيئة مشغل الفيديو.');
        }
      }
    }

    const cleanupWrapper = playerWrapperRef.current;

    mountSecurePlayer();

    return () => {
      active = false;
      if (pollInterval) clearInterval(pollInterval);
      try {
        if (playerRef.current && typeof playerRef.current.destroy === 'function') {
          playerRef.current.destroy();
        }
      } catch {}
      playerRef.current = null;
      if (cleanupWrapper) {
        cleanupWrapper.innerHTML = '';
      }
    };
  }, [courseId, itemId, videoIdOrUrl, reloadNonce]);

  // Anti-Recording & Privacy Blur Shield on Window Blur (ignores internal iframe focus)
  useEffect(() => {
    const handleBlur = () => {
      if (sourceType !== 'internal_secured') return;
      if (document.activeElement?.tagName === 'IFRAME') return;
      setIsWindowBlurred(true);
    };
    const handleFocus = () => {
      setIsWindowBlurred(false);
    };

    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [sourceType]);

  // Auto-hide controls after 3.5s of inactivity while playing
  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    if (isPlaying) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3500);
    }
  };

  // Official YT.Player Playback Handlers
  const togglePlayPause = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    setIsPlaying((prev) => {
      const next = !prev;
      try {
        if (next && typeof player.playVideo === 'function') {
          player.playVideo();
        } else if (!next && typeof player.pauseVideo === 'function') {
          player.pauseVideo();
        }
      } catch {}
      return next;
    });
  }, []);

  const seekExact = useCallback(
    (seconds: number, autoPlay: boolean = true) => {
      const clamped = Math.max(0, totalDuration > 0 ? Math.min(totalDuration, seconds) : seconds);
      setCurrentTime(clamped);
      const player = playerRef.current;
      if (player) {
        try {
          if (typeof player.seekTo === 'function') player.seekTo(clamped, true);
          if (autoPlay && typeof player.playVideo === 'function') {
            player.playVideo();
            setIsPlaying(true);
          }
        } catch {}
      }
    },
    [totalDuration]
  );

  const seekDelta = useCallback(
    (delta: number) => {
      const liveNow =
        playerRef.current && typeof playerRef.current.getCurrentTime === 'function'
          ? Math.floor(Number(playerRef.current.getCurrentTime()) || currentTime)
          : currentTime;
      const target = Math.max(0, totalDuration > 0 ? Math.min(totalDuration, liveNow + delta) : liveNow + delta);
      seekExact(target, isPlaying);
    },
    [currentTime, totalDuration, isPlaying, seekExact]
  );

  const seekToPercentage = useCallback(
    (pct: number) => {
      if (totalDuration <= 0) return;
      const target = Math.floor(totalDuration * pct);
      seekExact(target, true);
    },
    [totalDuration, seekExact]
  );

  const changeVolume = useCallback((val: number) => {
    setVolume(val);
    setIsMuted(val === 0);
    const player = playerRef.current;
    if (player) {
      try {
        if (val > 0 && typeof player.unMute === 'function') player.unMute();
        if (typeof player.setVolume === 'function') player.setVolume(val);
        if (val === 0 && typeof player.mute === 'function') player.mute();
      } catch {}
    }
  }, []);

  const toggleMute = useCallback(() => {
    const player = playerRef.current;
    setIsMuted((prev) => {
      const nextMuted = !prev;
      if (player) {
        try {
          if (nextMuted && typeof player.mute === 'function') player.mute();
          else if (!nextMuted && typeof player.unMute === 'function') player.unMute();
        } catch {}
      }
      return nextMuted;
    });
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    const doc = document as any;
    const el = containerRef.current as any;
    const isFs =
      doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement;

    if (!isFs) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      } else if (el.mozRequestFullScreen) {
        el.mozRequestFullScreen();
      } else if (el.msRequestFullscreen) {
        el.msRequestFullscreen();
      }
      setIsFullscreen(true);
    } else {
      if (doc.exitFullscreen) {
        doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitExitFullscreen) {
        doc.webkitExitFullscreen();
      } else if (doc.mozCancelFullScreen) {
        doc.mozCancelFullScreen();
      } else if (doc.msExitFullscreen) {
        doc.msExitFullscreen();
      }
      setIsFullscreen(false);
    }
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      const doc = document as any;
      const isFs = Boolean(
        doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement
      );
      setIsFullscreen(isFs);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    document.addEventListener('mozfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.removeEventListener('mozfullscreenchange', handleFsChange);
    };
  }, []);

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    setShowSpeedMenu(false);
    try {
      if (playerRef.current && typeof playerRef.current.setPlaybackRate === 'function') {
        playerRef.current.setPlaybackRate(speed);
      }
    } catch {}
  };

  // Timestamp Notes Handlers
  const handleOpenAddNote = useCallback(
    (timeOverride?: number) => {
      const liveTime =
        playerRef.current && typeof playerRef.current.getCurrentTime === 'function'
          ? Math.floor(Number(playerRef.current.getCurrentTime()) || currentTime)
          : currentTime;
      const target = timeOverride !== undefined ? timeOverride : liveTime;

      wasPlayingBeforeNoteRef.current = isPlaying;
      if (isPlaying && playerRef.current && typeof playerRef.current.pauseVideo === 'function') {
        try {
          playerRef.current.pauseVideo();
          setIsPlaying(false);
        } catch {}
      }

      setEditingNoteId(null);
      setNoteTimestamp(target);
      setNoteTitle('');
      setNoteContent('');
      setNoteTag('important');
      setSelectedColor('amber');
      setIsNoteModalOpen(true);
    },
    [currentTime, isPlaying]
  );

  const handleOpenEditNote = (note: VideoTimestampNote) => {
    wasPlayingBeforeNoteRef.current = false;
    setEditingNoteId(note.id);
    setNoteTimestamp(note.timestampSeconds);
    setNoteTitle(note.title);
    setNoteContent(note.content || '');
    setNoteTag(note.tag);
    setSelectedColor(note.color || 'amber');
    setIsNoteModalOpen(true);
  };

  // Anti-DevTools & Player Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'F12' ||
        (e.ctrlKey &&
          e.shiftKey &&
          (e.key === 'I' || e.key === 'i' || e.key === 'J' || e.key === 'j' || e.key === 'C' || e.key === 'c')) ||
        (e.ctrlKey && (e.key === 'U' || e.key === 'u' || e.key === 'S' || e.key === 's'))
      ) {
        e.preventDefault();
        return false;
      }

      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea') return;

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'arrowright':
        case 'l':
          e.preventDefault();
          seekDelta(10);
          break;
        case 'arrowleft':
        case 'j':
          e.preventDefault();
          seekDelta(-10);
          break;
        case 'arrowup':
          e.preventDefault();
          changeVolume(Math.min(100, volume + 5));
          break;
        case 'arrowdown':
          e.preventDefault();
          changeVolume(Math.max(0, volume - 5));
          break;
        case 'm':
          e.preventDefault();
          toggleMute();
          break;
        case 'f':
          e.preventDefault();
          toggleFullscreen();
          break;
        case 'b':
          e.preventDefault();
          handleOpenAddNote();
          break;
        case '?':
          setShowKeyboardHints((prev) => !prev);
          break;
        default:
          if (/^[0-9]$/.test(e.key)) {
            e.preventDefault();
            const pct = parseInt(e.key, 10) / 10;
            seekToPercentage(pct);
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    volume,
    togglePlayPause,
    seekDelta,
    seekToPercentage,
    changeVolume,
    toggleMute,
    toggleFullscreen,
    handleOpenAddNote,
  ]);

  const handleSaveNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;

    saveStudentVideoNote({
      id: editingNoteId || undefined,
      itemId,
      courseId,
      timestampSeconds: noteTimestamp,
      timestampFormatted: formatVideoTime(noteTimestamp),
      title: noteTitle.trim(),
      content: noteContent.trim(),
      tag: noteTag,
      color: selectedColor,
    });

    setNotes(getStudentVideoNotes(itemId));
    setIsNoteModalOpen(false);
    setEditingNoteId(null);
    setNoteSuccessToast(true);
    setTimeout(() => setNoteSuccessToast(false), 3000);

    if (wasPlayingBeforeNoteRef.current && playerRef.current && typeof playerRef.current.playVideo === 'function') {
      try {
        playerRef.current.playVideo();
        setIsPlaying(true);
      } catch {}
    }
    wasPlayingBeforeNoteRef.current = false;
  };

  const handleDeleteNote = (id: string) => {
    deleteStudentVideoNote(id);
    setNotes(getStudentVideoNotes(itemId));
  };

  const handleNoteCardClick = (note: VideoTimestampNote) => {
    setJumpNotePrompt(note);
  };

  const handleConfirmJump = () => {
    if (jumpNotePrompt) {
      seekExact(jumpNotePrompt.timestampSeconds, true);
      setJumpNotePrompt(null);
      containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      if (notesFilterTag !== 'all' && n.tag !== notesFilterTag) return false;
      if (notesSearch.trim()) {
        const q = notesSearch.trim().toLowerCase();
        return (
          n.title.toLowerCase().includes(q) ||
          (n.content || '').toLowerCase().includes(q) ||
          n.timestampFormatted.includes(q)
        );
      }
      return true;
    });
  }, [notes, notesFilterTag, notesSearch]);

  return (
    <div className="space-y-5 select-none font-sans" id="mradwan_secured_video_root">
      {/* Top Security Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold rounded-full">
            <ShieldCheck className="w-3.5 h-3.5" />
            مشغل فيديو محمي ومعتمد
          </span>
          <span className="hidden sm:inline text-slate-500 dark:text-slate-400 text-[11px] font-bold">
            مدة المحاضرة الفعلية:{' '}
            {detectedDurationLabel || (totalDuration > 0 ? formatVideoTime(totalDuration) : 'جاري التحديد التلقائي...')}
          </span>
        </div>
      </div>

      {/* Video Container Shell (100% YouTube Embed Policy Compliant, No Illegal Cropping, No Dynamic Floating Numbers) */}
      <div
        ref={containerRef}
        onContextMenu={(e) => e.preventDefault()}
        onMouseMove={handleMouseMove}
        onMouseEnter={() => setShowControls(true)}
        className="relative w-full rounded-3xl overflow-hidden bg-slate-950 border border-slate-800 shadow-2xl group flex flex-col justify-between aspect-video"
      >
        {/* Main Official YouTube IFrame Player Host */}
        <div className="relative w-full h-full bg-black overflow-hidden flex items-center justify-center">
          <div ref={playerWrapperRef} className="w-full h-full" />

          {/* Loading Overlay */}
          {playerStatus === 'loading' && (
            <div className="absolute inset-0 z-10 bg-slate-950 flex flex-col items-center justify-center gap-3 text-white">
              <div className="w-11 h-11 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin" />
              <p className="text-xs font-bold text-slate-300">جاري تأمين وتجهيز مشغل المحاضرة...</p>
            </div>
          )}

          {/* Error Overlay */}
          {playerStatus === 'error' && (
            <div className="absolute inset-0 z-30 bg-slate-950/95 flex flex-col items-center justify-center gap-4 p-6 text-center text-white">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
                <AlertCircle className="w-7 h-7" />
              </div>
              <p className="text-sm font-black max-w-md leading-relaxed text-slate-200">{playerError}</p>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition-all"
              >
                <RefreshCw className="w-4 h-4" />
                <span>إعادة المحاولة</span>
              </button>
            </div>
          )}

          {/* Privacy Blur Shield when switching windows/tabs */}
          {isWindowBlurred && sourceType === 'internal_secured' && playerStatus === 'ready' && (
            <div className="absolute inset-0 z-30 bg-slate-950/85 backdrop-blur-xl flex flex-col items-center justify-center gap-2 text-white p-6 text-center pointer-events-none">
              <ShieldCheck className="w-10 h-10 text-emerald-400" />
              <p className="text-sm font-black">تم تفعيل وضع الخصوصية وحماية المحاضرة</p>
              <p className="text-xs text-slate-400 font-bold">انقر على نافذة المنصة لمتابعة المشاهدة</p>
            </div>
          )}

          {/* Transparent Click-to-Play/Pause & Right-Click Guard Layer */}
          {playerStatus === 'ready' && (
            <div
              onClick={togglePlayPause}
              onDoubleClick={toggleFullscreen}
              onContextMenu={(e) => e.preventDefault()}
              className="absolute inset-0 z-10 cursor-pointer bg-transparent"
              title="انقر للتشغيل / الإيقاف المؤقت"
            />
          )}
        </div>

        {/* Top Fast Action Bar */}
        <div
          className={`absolute top-0 inset-x-0 p-2.5 sm:p-4 z-20 flex items-center justify-between transition-opacity duration-300 bg-gradient-to-b from-slate-950/80 via-slate-950/35 to-transparent ${
            showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="px-2.5 py-1 bg-slate-900/85 backdrop-blur-md border border-slate-700/60 rounded-lg sm:rounded-xl text-white">
              <h3 className="font-black text-[11px] sm:text-xs md:text-sm drop-shadow truncate max-w-[140px] sm:max-w-xs md:max-w-md">
                {title}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Add Bookmark / Note at Current Minute */}
            <button
              type="button"
              onClick={() => handleOpenAddNote()}
              className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3.5 sm:py-1.5 bg-emerald-600/90 hover:bg-emerald-600 text-white rounded-lg sm:rounded-xl font-bold sm:font-black text-[10px] sm:text-xs backdrop-blur-md shadow-lg transition-all hover:scale-105 active:scale-95 shrink-0"
              title="تدوين ملاحظة وعلامة مراجعة عند هذه الدقيقة (B)"
            >
              <BookmarkPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden xs:inline">ملاحظة {formatVideoTime(currentTime)}</span>
              <span className="xs:hidden">ملاحظة</span>
            </button>

            {/* Keyboard Shortcuts Helper Toggle */}
            <button
              type="button"
              onClick={() => setShowKeyboardHints((prev) => !prev)}
              className="p-1.5 sm:p-2 bg-slate-900/80 hover:bg-slate-800 text-slate-300 rounded-lg sm:rounded-xl backdrop-blur-md border border-slate-700/60 transition-colors shrink-0"
              title="اختصارات لوحة المفاتيح"
            >
              <Keyboard className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>

        {/* Center Play Splash on Pause */}
        {playerStatus === 'ready' && !isPlaying && (
          <div
            onClick={togglePlayPause}
            className="absolute inset-0 z-20 flex items-center justify-center cursor-pointer pointer-events-auto"
          >
            <div className="w-14 h-14 sm:w-16 sm:h-16 md:w-20 md:h-20 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white flex items-center justify-center shadow-2xl backdrop-blur-md transition-transform hover:scale-110 active:scale-95 border-2 border-white/20">
              <Play className="w-7 h-7 sm:w-8 sm:h-8 md:w-10 md:h-10 fill-white ml-0.5" />
            </div>
          </div>
        )}

        {/* Bottom Custom Bar & Interactive Timeline */}
        <div
          dir="ltr"
          className={`absolute bottom-0 inset-x-0 pt-6 px-2 sm:px-3.5 pb-2 sm:pb-3 z-20 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent space-y-1 sm:space-y-2 transition-opacity duration-300 ${
            showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Custom Sleek LTR Progress Track with Note Markers */}
          <div
            dir="ltr"
            className="relative w-full group/track cursor-pointer py-1 sm:py-2 select-none"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const clickX = e.clientX - rect.left;
              const pct = Math.max(0, Math.min(1, clickX / rect.width));
              setHoverPct(pct);
              if (totalDuration > 0) {
                setHoverTime(Math.floor(pct * totalDuration));
              }
            }}
            onMouseLeave={() => {
              setHoverPct(null);
              setHoverTime(null);
            }}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const clickX = e.clientX - rect.left;
              const pct = Math.max(0, Math.min(1, clickX / rect.width));
              seekToPercentage(pct);
            }}
          >
            {/* Hover Timestamp Floating Tooltip */}
            {hoverPct !== null && hoverTime !== null && (
              <div
                className="absolute -top-8 -translate-x-1/2 px-2 py-0.5 sm:px-2.5 sm:py-1 bg-slate-900/95 text-white font-mono text-[10px] sm:text-[11px] font-black rounded-lg border border-slate-700 shadow-2xl pointer-events-none z-40 whitespace-nowrap flex items-center gap-1 backdrop-blur-md"
                style={{ left: `${hoverPct * 100}%` }}
              >
                <span>{formatVideoTime(hoverTime)}</span>
                <div className="absolute top-full left-1/2 -translate-x-1/2 w-0 h-0 border-x-4 border-x-transparent border-t-4 border-t-slate-900" />
              </div>
            )}

            {/* Hover Guide Line */}
            {hoverPct !== null && (
              <div
                className="absolute top-1 bottom-1 w-0.5 bg-white/40 pointer-events-none z-20 rounded-full"
                style={{ left: `${hoverPct * 100}%` }}
              />
            )}

            {/* Background Track */}
            <div className="w-full h-1.5 sm:h-2 group-hover/track:h-2 sm:group-hover/track:h-3 bg-slate-900/90 rounded-full overflow-hidden relative transition-all shadow-inner border border-slate-700/60">
              <div
                className="h-full bg-gradient-to-r from-red-500 via-amber-400 via-emerald-400 to-sky-400 transition-all rounded-full relative shadow-[0_0_12px_rgba(56,189,248,0.5)]"
                style={{ width: `${totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0}%` }}
              >
                <div className="absolute inset-0 bg-white/15 animate-pulse rounded-full" />
              </div>
            </div>

            {/* Scrubber Thumb */}
            <div
              className="absolute top-1/2 -translate-y-1/2 w-3 h-3 sm:w-4 sm:h-4 rounded-full bg-white shadow-[0_0_12px_rgba(56,189,248,0.9)] border-2 border-slate-950 opacity-0 group-hover/track:opacity-100 transition-opacity -ml-1.5 sm:-ml-2 pointer-events-none z-30"
              style={{ left: `${totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0}%` }}
            />

            {/* Pinned Note Marker Dots Along The Progress Bar */}
            {notes.map((n) => {
              const markerPct =
                totalDuration > 0 ? Math.min(100, Math.max(0, (n.timestampSeconds / totalDuration) * 100)) : 0;
              return (
                <div
                  key={n.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleNoteCardClick(n);
                  }}
                  className="absolute top-1/2 -translate-y-1/2 -ml-1.5 w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 bg-amber-400 border-2 border-slate-950 rounded-full hover:scale-150 transition-transform cursor-pointer z-30 shadow-lg flex items-center justify-center ring-2 ring-amber-400/40"
                  style={{ left: `${markerPct}%` }}
                  title={`[${n.timestampFormatted}] ${n.title}`}
                >
                  <div className="w-1 h-1 bg-slate-950 rounded-full" />
                </div>
              );
            })}
          </div>

          {/* Controls Bar Row */}
          <div className="flex items-center justify-between text-white text-xs font-bold bg-slate-950/85 backdrop-blur-md px-2 py-1 sm:px-3 sm:py-1.5 rounded-xl sm:rounded-2xl border border-slate-800/80 shadow-2xl gap-1 sm:gap-2">
            {/* Left Controls & Volume */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={togglePlayPause}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95 shrink-0"
                title={isPlaying ? 'إيقاف مؤقت (Space)' : 'تشغيل (Space)'}
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-white" />
                ) : (
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-white ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => seekDelta(-10)}
                className="p-1 sm:p-1.5 text-slate-300 hover:text-emerald-400 transition-colors shrink-0 rounded-lg"
                title="تراجع 10 ثوانٍ (Arrow Left / J)"
              >
                <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              <button
                type="button"
                onClick={() => seekDelta(10)}
                className="p-1 sm:p-1.5 text-slate-300 hover:text-emerald-400 transition-colors shrink-0 rounded-lg"
                title="تقديم 10 ثوانٍ (Arrow Right / L)"
              >
                <RotateCw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              {/* Mobile Mute Toggle */}
              <button
                type="button"
                onClick={toggleMute}
                className="sm:hidden p-1 text-slate-300 hover:text-emerald-400 transition-colors shrink-0 rounded-lg hover:bg-slate-900"
                title="كتم / تشغيل الصوت (M)"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                ) : volume < 50 ? (
                  <Volume1 className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                )}
              </button>

              {/* Desktop Volume Slider */}
              <div
                dir="ltr"
                className="hidden sm:flex items-center gap-1.5 bg-slate-900/90 px-2 py-1 rounded-xl border border-slate-800"
              >
                <button
                  type="button"
                  onClick={toggleMute}
                  className="p-1 hover:text-emerald-400 transition-colors"
                  title="كتم / تشغيل الصوت (M)"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  ) : volume < 50 ? (
                    <Volume1 className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => changeVolume(Math.max(0, volume - 10))}
                  className="p-0.5 text-slate-400 hover:text-rose-400 transition-colors rounded"
                  title="خفض الصوت 10%"
                >
                  <Minus className="w-2.5 h-2.5" />
                </button>

                <div className="relative w-16 sm:w-20 h-2 bg-slate-800 rounded-full overflow-hidden border border-slate-700/60">
                  <div
                    className="h-full bg-gradient-to-r from-red-500 via-amber-400 via-emerald-400 to-sky-400 rounded-full transition-all shadow-sm"
                    style={{ width: `${isMuted ? 0 : volume}%` }}
                  />
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={isMuted ? 0 : volume}
                    onChange={(e) => changeVolume(Number(e.target.value))}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    title={`مستوى الصوت: ${isMuted ? 0 : volume}%`}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => changeVolume(Math.min(100, volume + 10))}
                  className="p-0.5 text-slate-400 hover:text-emerald-400 transition-colors rounded"
                  title="رفع الصوت 10%"
                >
                  <Plus className="w-2.5 h-2.5" />
                </button>

                <span className="font-mono text-[10px] text-slate-300 font-bold w-6 text-center">
                  {isMuted ? '0%' : `${volume}%`}
                </span>
              </div>

              <span className="font-mono text-slate-300 text-[10px] sm:text-[11px] tracking-tight whitespace-nowrap">
                {formatVideoTime(currentTime)} <span className="text-slate-500">/</span>{' '}
                {totalDuration > 0 ? formatVideoTime(totalDuration) : detectedDurationLabel || '--:--'}
              </span>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-1 sm:gap-2 relative shrink-0">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowSpeedMenu((prev) => !prev)}
                  className="px-1.5 py-0.5 sm:px-2 sm:py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700/60 rounded-lg text-[10px] sm:text-[11px] font-mono text-slate-200 flex items-center gap-0.5 sm:gap-1"
                  title="سرعة التشغيل"
                >
                  <span>{playbackSpeed}x</span>
                  <ChevronDown className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-slate-400" />
                </button>

                {showSpeedMenu && (
                  <div className="absolute bottom-full mb-2 right-0 bg-slate-900/95 backdrop-blur-md border border-slate-800 rounded-xl p-1 shadow-2xl flex flex-col gap-0.5 z-40 min-w-[70px]">
                    {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((spd) => (
                      <button
                        type="button"
                        key={spd}
                        onClick={() => handleSpeedChange(spd)}
                        className={`px-3 py-1 text-[11px] font-mono rounded-lg text-right transition-colors ${
                          playbackSpeed === spd
                            ? 'bg-emerald-600 text-white font-black'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-1 sm:p-1.5 rounded-lg sm:rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/50 shadow-md shadow-emerald-600/30 transition-all active:scale-95 flex items-center justify-center min-w-[30px] min-h-[30px] sm:min-w-[34px] sm:min-h-[34px] shrink-0"
                title={isFullscreen ? 'تصغير الشاشة (F)' : 'تكبير الفيديو ملء الشاشة (F)'}
              >
                {isFullscreen ? (
                  <Minimize className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                ) : (
                  <Maximize className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Keyboard Shortcuts Hint Overlay */}
      {showKeyboardHints && (
        <div className="p-4 bg-slate-900/95 border border-slate-800 rounded-2xl text-xs text-slate-300 space-y-2 animate-fadeIn shadow-xl">
          <div className="flex items-center justify-between font-black text-white">
            <span className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-emerald-400" />
              اختصارات لوحة المفاتيح للتحكم السلس في المحاضرة:
            </span>
            <button type="button" onClick={() => setShowKeyboardHints(false)} className="text-slate-500 hover:text-white">
              ✕
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
            <div className="p-2 bg-slate-950 rounded-xl border border-slate-800">
              <span className="text-emerald-400 font-bold">Space / K:</span> تشغيل / إيقاف
            </div>
            <div className="p-2 bg-slate-950 rounded-xl border border-slate-800">
              <span className="text-emerald-400 font-bold">Right / Left:</span> تقديم / ترجيع 10ث
            </div>
            <div className="p-2 bg-slate-950 rounded-xl border border-slate-800">
              <span className="text-emerald-400 font-bold">Up / Down:</span> رفع وخفض الصوت
            </div>
            <div className="p-2 bg-slate-950 rounded-xl border border-slate-800">
              <span className="text-emerald-400 font-bold">M / F:</span> كتم الصوت / ملء الشاشة
            </div>
            <div className="p-2 bg-slate-950 rounded-xl border border-slate-800">
              <span className="text-emerald-400 font-bold">0 .. 9:</span> القفز إلى 0% حتى 90%
            </div>
            <div className="p-2 bg-slate-950 rounded-xl border border-slate-800">
              <span className="text-emerald-400 font-bold">B:</span> إضافة ملاحظة عند الدقيقة
            </div>
          </div>
        </div>
      )}

      {/* Success Toast */}
      {noteSuccessToast && (
        <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-bold text-xs rounded-2xl flex items-center gap-2.5 animate-fadeIn">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>تم حفظ الملاحظة وعلامة المراجعة بنجاح! يمكنك مراجعتها والقفز إليها في أي وقت.</span>
        </div>
      )}

      {/* Interactive Timestamp Notes & Student Study Cards Section */}
      <div className="bg-slate-50/70 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 md:p-7 space-y-6 shadow-sm relative">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 bg-gradient-to-br from-amber-500/20 to-amber-600/10 text-amber-600 dark:text-amber-400 rounded-2xl flex items-center justify-center border border-amber-500/30 shadow-sm">
              <Pin className="w-6 h-6 rotate-45" />
            </div>
            <div>
              <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                لوحة الاسكتشات والملاحظات الحائطية ({notes.length})
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                أوراق واسكتشات مثبتة على الدقيقة المحددة — اضغط على أي بطاقة للعودة لنقطة الشرح فوراً.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleOpenAddNote()}
            className="flex items-center justify-center gap-2 px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs rounded-2xl shadow-lg transition-all self-start sm:self-auto hover:scale-105 active:scale-95 border border-emerald-400/30"
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>+ تثبيت ورقة جديدة عند {formatVideoTime(currentTime)}</span>
          </button>
        </div>

        {/* Search & Tag Filter Bar when notes exist */}
        {notes.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={notesSearch}
                onChange={(e) => setNotesSearch(e.target.value)}
                placeholder="ابحث داخل ملاحظات هذا الدرس أو التوقيت..."
                className="w-full pr-9 pl-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'الكل' },
                { id: 'important', label: 'قاعدة هامة' },
                { id: 'exam_tip', label: 'سؤال متوقع' },
                { id: 'grammar_rule', label: 'جرامر' },
                { id: 'review_later', label: 'مراجعة' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setNotesFilterTag(t.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all ${
                    notesFilterTag === t.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-emerald-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Pinned Wall Sketches Grid */}
        {notes.length === 0 ? (
          <div className="py-12 text-center bg-white/60 dark:bg-slate-950/60 rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-800 text-slate-400 text-xs font-bold space-y-2">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
              <Pin className="w-6 h-6 rotate-45" />
            </div>
            <p className="text-sm font-black text-slate-700 dark:text-slate-300">لوحة الملاحظات فارغة حالياً</p>
            <p className="text-xs text-slate-500">
              أثناء سماع المستر، اضغط على زر &quot;تثبيت ورقة جديدة&quot; أو حرف B لتدوين ملاحظة عند نفس الدقيقة
            </p>
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="py-8 text-center text-xs font-bold text-slate-500">
            لا توجد ملاحظات مطابقة للبحث الحالي.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-3">
            {filteredNotes.map((n, index) => {
              const rotationClass =
                index % 4 === 0 ? '-rotate-1' : index % 4 === 1 ? 'rotate-1' : index % 4 === 2 ? '-rotate-1.5' : 'rotate-1.5';

              const paperThemes: Record<
                string,
                {
                  paperBg: string;
                  paperBorder: string;
                  pinColor: string;
                  pinShadow: string;
                  badgeBg: string;
                  contentBg: string;
                }
              > = {
                amber: {
                  paperBg: 'bg-[#fffdf5] dark:bg-[#201910]',
                  paperBorder: 'border-amber-300 dark:border-amber-700/60',
                  pinColor: 'bg-amber-500 ring-amber-300',
                  pinShadow: 'shadow-amber-500/50',
                  badgeBg: 'bg-amber-500 text-white',
                  contentBg: 'bg-amber-50/60 dark:bg-amber-950/40 border-amber-200/60 dark:border-amber-900/40',
                },
                emerald: {
                  paperBg: 'bg-[#f6fbf8] dark:bg-[#0e1f18]',
                  paperBorder: 'border-emerald-300 dark:border-emerald-700/60',
                  pinColor: 'bg-emerald-500 ring-emerald-300',
                  pinShadow: 'shadow-emerald-500/50',
                  badgeBg: 'bg-emerald-600 text-white',
                  contentBg: 'bg-emerald-50/60 dark:bg-emerald-950/40 border-emerald-200/60 dark:border-emerald-900/40',
                },
                rose: {
                  paperBg: 'bg-[#fff7f8] dark:bg-[#241016]',
                  paperBorder: 'border-rose-300 dark:border-rose-700/60',
                  pinColor: 'bg-rose-500 ring-rose-300',
                  pinShadow: 'shadow-rose-500/50',
                  badgeBg: 'bg-rose-600 text-white',
                  contentBg: 'bg-rose-50/60 dark:bg-rose-950/40 border-rose-200/60 dark:border-rose-900/40',
                },
                blue: {
                  paperBg: 'bg-[#f6faff] dark:bg-[#0f1b29]',
                  paperBorder: 'border-sky-300 dark:border-sky-700/60',
                  pinColor: 'bg-sky-500 ring-sky-300',
                  pinShadow: 'shadow-sky-500/50',
                  badgeBg: 'bg-sky-600 text-white',
                  contentBg: 'bg-sky-50/60 dark:bg-sky-950/40 border-sky-200/60 dark:border-sky-900/40',
                },
                purple: {
                  paperBg: 'bg-[#faf6ff] dark:bg-[#1d1026]',
                  paperBorder: 'border-purple-300 dark:border-purple-700/60',
                  pinColor: 'bg-purple-500 ring-purple-300',
                  pinShadow: 'shadow-purple-500/50',
                  badgeBg: 'bg-purple-600 text-white',
                  contentBg: 'bg-purple-50/60 dark:bg-purple-950/40 border-purple-200/60 dark:border-purple-900/40',
                },
              };

              const theme = paperThemes[n.color] || paperThemes.amber;

              const tagLabels: Record<string, string> = {
                important: 'قاعدة هامة',
                exam_tip: 'سؤال متوقع',
                grammar_rule: 'شرح جرامر',
                review_later: 'مراجعة لاحقة',
                general: 'ملاحظة عامة',
              };

              return (
                <div
                  key={n.id}
                  onClick={() => handleNoteCardClick(n)}
                  className={`relative p-5 rounded-2xl border-2 transition-all duration-300 cursor-pointer group flex flex-col justify-between space-y-3.5 shadow-lg hover:shadow-2xl hover:rotate-0 hover:scale-[1.03] hover:z-20 ${rotationClass} ${theme.paperBg} ${theme.paperBorder}`}
                >
                  {/* 3D Pushpin */}
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                    <div
                      className={`w-6 h-6 rounded-full ${theme.pinColor} ring-2 shadow-lg ${theme.pinShadow} flex items-center justify-center border-2 border-white dark:border-slate-900 relative`}
                    >
                      <div className="w-1.5 h-1.5 rounded-full bg-white/90 absolute top-1 left-1" />
                    </div>
                  </div>

                  {/* Header */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200/60 dark:border-slate-800/60 pb-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-md font-mono font-black text-xs shadow-sm flex items-center gap-1 ${theme.badgeBg}`}
                        >
                          <Bookmark className="w-3 h-3" />
                          <span>{n.timestampFormatted}</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                          {tagLabels[n.tag] || 'ملاحظة'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEditNote(n);
                          }}
                          className="p-1 text-slate-400 hover:text-emerald-500 transition-colors rounded-lg hover:bg-emerald-500/10"
                          title="تعديل الملاحظة"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteNote(n.id);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-500 transition-colors rounded-lg hover:bg-rose-500/10"
                          title="إزالة الورقة من الحائط"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <h5 className="font-black text-sm text-slate-900 dark:text-white leading-snug">{n.title}</h5>

                    {n.content && (
                      <div
                        className={`text-xs text-slate-700 dark:text-slate-200 font-medium leading-relaxed p-3 rounded-xl border ${theme.contentBg} shadow-inner`}
                      >
                        {n.content}
                      </div>
                    )}
                  </div>

                  {/* Footer Actions */}
                  <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between gap-2 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEnlargedNote(n);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-900/90 hover:bg-emerald-500 hover:text-white dark:hover:bg-emerald-500 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition-all shadow-xs"
                      title="تكبير الملاحظة وقراءتها بحجم كامل"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>تكبير الورقة</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        seekExact(n.timestampSeconds, true);
                        containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 transition-all shadow-xs"
                      title={`انتقال للشرح عند ${n.timestampFormatted}`}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>انتقال ({n.timestampFormatted})</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Enlarged Note Fullscreen / Zoom Modal */}
      {enlargedNote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/85 backdrop-blur-md animate-fadeIn overflow-y-auto">
          <div
            className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border-2 rounded-3xl shadow-2xl overflow-hidden my-auto space-y-5 p-6 sm:p-8"
            style={{
              borderColor:
                enlargedNote.color === 'emerald'
                  ? '#10b981'
                  : enlargedNote.color === 'rose'
                  ? '#f43f5e'
                  : enlargedNote.color === 'blue'
                  ? '#0ea5e9'
                  : enlargedNote.color === 'purple'
                  ? '#a855f7'
                  : '#f59e0b',
            }}
          >
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
              <div className="w-8 h-8 rounded-full bg-emerald-500 ring-4 ring-emerald-200 dark:ring-emerald-900 shadow-xl flex items-center justify-center border-2 border-white relative">
                <div className="w-2 h-2 rounded-full bg-white absolute top-1.5 left-1.5" />
              </div>
            </div>

            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4 pt-2">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono font-black text-sm rounded-xl border border-emerald-500/20 flex items-center gap-1.5">
                  <Bookmark className="w-4 h-4" />
                  <span>{enlargedNote.timestampFormatted}</span>
                </span>
                <span className="text-xs font-bold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {enlargedNote.tag === 'important'
                    ? 'قاعدة هامة'
                    : enlargedNote.tag === 'exam_tip'
                    ? 'سؤال متوقع'
                    : enlargedNote.tag === 'grammar_rule'
                    ? 'شرح جرامر'
                    : enlargedNote.tag === 'review_later'
                    ? 'مراجعة لاحقة'
                    : 'ملاحظة عامة'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setNoteZoomScale((prev) => Math.max(0.85, prev - 0.15))}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  title="تصغير حجم الخط"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono font-bold px-2 text-slate-500">
                  {Math.round(noteZoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setNoteZoomScale((prev) => Math.min(2.0, prev + 0.15))}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  title="تكبير حجم الخط"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined') {
                      navigator.clipboard.writeText(`${enlargedNote.title}\n\n${enlargedNote.content || ''}`);
                      setCopyToast(true);
                      setTimeout(() => setCopyToast(false), 2500);
                    }
                  }}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  title="نسخ نص الملاحظة"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel();
                      const textToRead = `${enlargedNote.title}. ${enlargedNote.content || ''}`;
                      const utterance = new SpeechSynthesisUtterance(textToRead);
                      utterance.lang = 'ar-EG';
                      window.speechSynthesis.speak(utterance);
                    }
                  }}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  title="قراءة الملاحظة صوتياً"
                >
                  <SpeakerIcon className="w-4 h-4 text-emerald-500" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEnlargedNote(null);
                    setNoteZoomScale(1);
                    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel();
                    }
                  }}
                  className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 transition-colors ml-1"
                  title="إغلاق نافذة التكبير"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {copyToast && (
              <div className="p-2.5 rounded-xl bg-emerald-500 text-white font-bold text-xs text-center flex items-center justify-center gap-2 animate-fadeIn">
                <Check className="w-4 h-4" />
                <span>تم نسخ نص الملاحظة إلى الحافظة بنجاح!</span>
              </div>
            )}

            <div
              className="space-y-4 p-6 rounded-2xl bg-amber-50/40 dark:bg-slate-950/60 border border-amber-200/60 dark:border-slate-800 transition-transform origin-top"
              style={{ fontSize: `${16 * noteZoomScale}px` }}
            >
              <h3 className="font-black text-slate-900 dark:text-white leading-snug border-b border-slate-200 dark:border-slate-800 pb-3">
                {enlargedNote.title}
              </h3>

              {enlargedNote.content ? (
                <p className="font-medium text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {enlargedNote.content}
                </p>
              ) : (
                <p className="italic text-slate-400 text-sm">لا توجد تفاصيل إضافية مكتوبة في هذه الملاحظة.</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-xs text-slate-400 font-mono">
                تاريخ التدوين: {new Date(enlargedNote.createdAt).toLocaleString('ar-EG')}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEnlargedNote(null);
                    setNoteZoomScale(1);
                  }}
                  className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl"
                >
                  إغلاق
                </button>

                <button
                  type="button"
                  onClick={() => {
                    seekExact(enlargedNote.timestampSeconds, true);
                    setEnlargedNote(null);
                    setNoteZoomScale(1);
                    containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-lg transition-all hover:scale-105 active:scale-95"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>تشغيل الفيديو عند [{enlargedNote.timestampFormatted}]</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Note Jump Prompt Modal */}
      {jumpNotePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-10 h-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center font-mono font-bold text-xs">
                  {jumpNotePrompt.timestampFormatted}
                </span>
                <h4 className="text-base font-black text-slate-900 dark:text-white truncate">{jumpNotePrompt.title}</h4>
              </div>
              <button type="button" onClick={() => setJumpNotePrompt(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {jumpNotePrompt.content && (
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 font-medium leading-relaxed">
                {jumpNotePrompt.content}
              </div>
            )}

            <div className="bg-amber-500/10 border border-amber-500/20 p-3.5 rounded-2xl text-xs text-amber-700 dark:text-amber-400 font-bold flex items-center gap-2">
              <Compass className="w-4 h-4 shrink-0" />
              <span>هل تريد القفز بالفيديو فوراً لنقطة الشرح عند الدقيقة [{jumpNotePrompt.timestampFormatted}]؟</span>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setJumpNotePrompt(null)}
                className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition-colors"
              >
                قراءة فقط (البقاء هنا)
              </button>
              <button
                type="button"
                onClick={handleConfirmJump}
                className="flex items-center gap-1.5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-lg transition-all hover:scale-105 active:scale-95"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>نعم، انتقل للشرح الآن</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Timestamp Note */}
      {isNoteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <BookmarkPlus className="w-5 h-5 text-emerald-600" />
                <span>
                  {editingNoteId ? 'تعديل الملاحظة' : 'تدوين بطاقة'} عند الدقيقة [{formatVideoTime(noteTimestamp)}]
                </span>
              </h4>
              <button
                type="button"
                onClick={() => {
                  setIsNoteModalOpen(false);
                  setEditingNoteId(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveNoteSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  نوع البطاقة والتصنيف
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'important', label: 'قاعدة هامة' },
                    { id: 'exam_tip', label: 'سؤال متوقع' },
                    { id: 'grammar_rule', label: 'شرح جرامر' },
                    { id: 'review_later', label: 'مراجعة لاحقة' },
                    { id: 'general', label: 'ملاحظة عامة' },
                  ].map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() => setNoteTag(t.id as any)}
                      className={`p-2 rounded-xl text-xs font-bold border transition-all ${
                        noteTag === t.id
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  لون البطاقة المميز
                </label>
                <div className="flex items-center gap-2">
                  {[
                    { id: 'amber', bg: 'bg-amber-500', name: 'أصفر كهرماني' },
                    { id: 'emerald', bg: 'bg-emerald-500', name: 'أخضر زمردي' },
                    { id: 'rose', bg: 'bg-rose-500', name: 'وردي ياقوتي' },
                    { id: 'blue', bg: 'bg-blue-500', name: 'أزرق سماوي' },
                    { id: 'purple', bg: 'bg-purple-500', name: 'بنفسجي ملكي' },
                  ].map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => setSelectedColor(c.id)}
                      className={`w-7 h-7 rounded-xl ${c.bg} transition-transform flex items-center justify-center ${
                        selectedColor === c.id
                          ? 'scale-125 ring-2 ring-slate-900 dark:ring-white shadow-md'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                      title={c.name}
                    >
                      {selectedColor === c.id && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  عنوان الفكرة / الملاحظة <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="مثال: الفرق بين Since و For"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-bold text-xs text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  تفاصيل الشرح (اختياري)
                </label>
                <textarea
                  rows={3}
                  placeholder="اكتب التوضيح أو ملخص القاعدة لتتذكره دائماً..."
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-medium text-xs text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsNoteModalOpen(false);
                    setEditingNoteId(null);
                  }}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-md"
                >
                  {editingNoteId ? 'حفظ التعديلات' : 'حفظ البطاقة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
