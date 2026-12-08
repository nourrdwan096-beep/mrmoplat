'use client';

import React, { useEffect, useState } from 'react';
import {
  Book,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Contrast,
  Copy,
  Download,
  Edit3,
  FileImage,
  FileText,
  Layers,
  Palette,
  Pin,
  Plus,
  Printer,
  RotateCw,
  Shuffle,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
  Check,
  CheckCircle2,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import RichContentViewer from '@/components/RichContentViewer';
import {
  CATEGORIES,
  NOTE_FONTS,
  NoteFontId,
  NotePage,
  NotePaperStyle,
  NotebookPrintColorMode,
  PAPER_STYLES,
  countWords,
  getFontById,
  getThemeByColor,
  stripHtml,
} from './notebookCatalog';

interface FlipNotebookBookProps {
  pages: NotePage[];
  filteredPages: NotePage[];
  currentPage: NotePage;
  currentPageIndex: number;
  studentName?: string;
  isCoverOpen: boolean;
  onToggleCover: (open: boolean) => void;
  viewMode: 'single' | 'spread';
  onChangeViewMode: (mode: 'single' | 'spread') => void;
  printColorMode: NotebookPrintColorMode;
  onChangePrintColorMode: (mode: NotebookPrintColorMode) => void;
  onSelectPage: (pageId: string, dir?: 1 | -1) => void;
  flipDirection: 1 | -1;
  onEditCurrent: () => void;
  onDuplicateCurrent: () => void;
  onDeleteCurrent: () => void;
  onTogglePin: (pageId: string) => void;
  onChangePaperStyleLive: (style: NotePaperStyle) => void;
  onChangeFontLive: (fontId: NoteFontId) => void;
  onStartNewPage: () => void;
  onDownloadImage: (mode: NotebookPrintColorMode) => void;
  onPrintMode: (mode: NotebookPrintColorMode) => void;
  isExportingImage: boolean;
  // Flashcards
  isAddingCard: boolean;
  setIsAddingCard: (v: boolean) => void;
  cardFrontInput: string;
  setCardFrontInput: (v: string) => void;
  cardBackInput: string;
  setCardBackInput: (v: string) => void;
  flippedCardIds: Record<string, boolean>;
  setFlippedCardIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onAddVocabCard: (e: React.FormEvent) => void;
  onToggleCardMastered: (cardId: string) => void;
  onDeleteVocabCard: (cardId: string) => void;
  onShuffleCards: () => void;
}

export default function FlipNotebookBook({
  pages,
  filteredPages,
  currentPage,
  currentPageIndex,
  studentName,
  isCoverOpen,
  onToggleCover,
  viewMode,
  onChangeViewMode,
  printColorMode,
  onChangePrintColorMode,
  onSelectPage,
  flipDirection,
  onEditCurrent,
  onDuplicateCurrent,
  onDeleteCurrent,
  onTogglePin,
  onChangePaperStyleLive,
  onChangeFontLive,
  onStartNewPage,
  onDownloadImage,
  onPrintMode,
  isExportingImage,
  isAddingCard,
  setIsAddingCard,
  cardFrontInput,
  setCardFrontInput,
  cardBackInput,
  setCardBackInput,
  flippedCardIds,
  setFlippedCardIds,
  onAddVocabCard,
  onToggleCardMastered,
  onDeleteVocabCard,
  onShuffleCards,
}: FlipNotebookBookProps) {
  const [showFontMenu, setShowFontMenu] = useState(false);

  const isBw = printColorMode === 'bw';
  const activeTheme = getThemeByColor(currentPage.color);
  const activePaper = currentPage.paperStyle || 'english';
  const activeFont = getFontById(currentPage.fontId);
  const totalFiltered = filteredPages.length;

  const canGoPrev = currentPageIndex > 0;
  const canGoNext = currentPageIndex < totalFiltered - 1;

  const handlePrev = () => {
    if (canGoPrev) {
      onSelectPage(filteredPages[currentPageIndex - 1].id, -1);
    }
  };

  const handleNext = () => {
    if (canGoNext) {
      onSelectPage(filteredPages[currentPageIndex + 1].id, 1);
    }
  };

  // Keyboard arrow navigation when reading the book
  useEffect(() => {
    if (!isCoverOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft' && currentPageIndex < filteredPages.length - 1) {
        onSelectPage(filteredPages[currentPageIndex + 1].id, 1);
      } else if (e.key === 'ArrowRight' && currentPageIndex > 0) {
        onSelectPage(filteredPages[currentPageIndex - 1].id, -1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCoverOpen, currentPageIndex, filteredPages, onSelectPage]);

  const totalWords = pages.reduce((acc, p) => acc + countWords(p.content), 0);
  const totalFlashcards = pages.reduce((acc, p) => acc + (p.vocabCards?.length || 0), 0);

  const facingNextPage =
    viewMode === 'spread' && currentPageIndex + 1 < totalFiltered
      ? filteredPages[currentPageIndex + 1]
      : null;

  const currentCards = currentPage.vocabCards || [];
  const masteredCardsCount = currentCards.filter((c) => c.mastered).length;

  // 3D Page-Flip Variants (RTL Book feel)
  const pageVariants = {
    enter: (dir: number) => ({
      rotateY: dir > 0 ? -42 : 42,
      opacity: 0,
      scale: 0.97,
      x: dir > 0 ? -28 : 28,
    }),
    center: {
      rotateY: 0,
      opacity: 1,
      scale: 1,
      x: 0,
    },
    exit: (dir: number) => ({
      rotateY: dir > 0 ? 42 : -42,
      opacity: 0,
      scale: 0.97,
      x: dir > 0 ? 28 : -28,
    }),
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-4">
        {/* Electronic Book Command Deck */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-sm">
          {/* Mode & Cover Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleCover(!isCoverOpen)}
              className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-colors ${
                !isCoverOpen
                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500'
              }`}
            >
              {isCoverOpen ? <Book className="w-3.5 h-3.5" /> : <BookOpen className="w-3.5 h-3.5" />}
              <span>{isCoverOpen ? 'إغلاق للغلاف' : 'فتح الدفتر'}</span>
            </button>

            {isCoverOpen && (
              <div className="hidden lg:flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => onChangeViewMode('spread')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors ${
                    viewMode === 'spread'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>صفحتان (كتاب مفتوح)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeViewMode('single')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors ${
                    viewMode === 'single'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>صفحة واحدة</span>
                </button>
              </div>
            )}

            {/* Color / B&W Ink Preview Toggle */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => onChangePrintColorMode('color')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors ${
                  printColorMode === 'color'
                    ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>ألوان</span>
              </button>
              <button
                type="button"
                onClick={() => onChangePrintColorMode('bw')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors ${
                  printColorMode === 'bw'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Contrast className="w-3.5 h-3.5" />
                <span>أبيض وأسود</span>
              </button>
            </div>
          </div>

          {/* Export PNG & Print Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isExportingImage}
              onClick={() => onDownloadImage('color')}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-[11px] flex items-center gap-1.5 transition-colors shadow-sm"
              title="تنزيل الصفحة كصورة PNG ملونة عالية الدقة"
            >
              <Download className="w-3.5 h-3.5" />
              <span>صورة (ألوان)</span>
            </button>

            <button
              type="button"
              disabled={isExportingImage}
              onClick={() => onDownloadImage('bw')}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-60 text-white font-black text-[11px] flex items-center gap-1.5 transition-colors"
              title="تنزيل الصفحة كصورة PNG أبيض وأسود جاهزة للطباعة"
            >
              <FileImage className="w-3.5 h-3.5" />
              <span>صورة (أبيض وأسود)</span>
            </button>

            <button
              type="button"
              onClick={() => onPrintMode('color')}
              className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-slate-700 dark:text-slate-200 font-bold text-[11px] flex items-center gap-1 transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-amber-500" />
              <span>طباعة ألوان</span>
            </button>

            <button
              type="button"
              onClick={() => onPrintMode('bw')}
              className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-900 dark:hover:border-white text-slate-700 dark:text-slate-200 font-bold text-[11px] flex items-center gap-1 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة B&amp;W</span>
            </button>
          </div>
        </div>

        {/* Notebook 3D Stage */}
        <div
          id="student-notes-printable"
          className={`notebook-3d-perspective ${isBw ? 'mm-bw-mode' : ''}`}
        >
          <AnimatePresence mode="wait">
            {!isCoverOpen ? (
              /* REALISTIC BOUND NOTEBOOK COVER */
              <motion.div
                key="notebook-cover"
                initial={{ opacity: 0, rotateY: -25, scale: 0.96 }}
                animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                exit={{ opacity: 0, rotateY: 45, scale: 0.96 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                className="relative max-w-2xl mx-auto rounded-r-3xl rounded-l-xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white shadow-2xl border border-amber-500/30 overflow-hidden p-8 sm:p-12 min-h-[540px] flex flex-col justify-between"
              >
                {/* Leather Spine Effect */}
                <div className="absolute right-0 top-0 bottom-0 w-7 sm:w-9 bg-gradient-to-l from-black/60 via-amber-500/20 to-transparent border-l border-amber-400/20" />
                {/* Bookmark Ribbon */}
                <div className="absolute left-8 top-0 w-7 h-28 bg-gradient-to-b from-rose-600 to-rose-700 shadow-lg rounded-b-lg flex items-end justify-center pb-2">
                  <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                </div>

                <div className="relative z-10 pr-4 space-y-5 text-center sm:text-right">
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-black">
                    <BookOpen className="w-4 h-4" />
                    <span>الدفتر الإلكتروني التفاعلي</span>
                  </div>

                  <div className="space-y-2 pt-2">
                    <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                      دفتر الطالب الذكي
                    </h2>
                    <p className="text-emerald-300/90 font-bold text-base sm:text-lg">
                      منصة Easy English • مع مستر محمد رضوان
                    </p>
                  </div>

                  {/* Embossed Owner Nameplate */}
                  <div className="mt-6 p-5 rounded-2xl bg-white/5 border border-amber-400/25 backdrop-blur-sm space-y-2">
                    <span className="text-[11px] font-bold text-amber-300/80 block">
                      صاحب الدفتر:
                    </span>
                    <div className="text-xl sm:text-2xl font-black text-white">
                      {studentName || 'طالب متفوق بالمنصة'}
                    </div>
                  </div>
                </div>

                {/* Cover Metrics & Open Action */}
                <div className="relative z-10 pr-4 space-y-5 pt-6 border-t border-white/10">
                  <div className="grid grid-cols-3 gap-3 text-center tabular-nums">
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-xl font-black text-amber-400">{pages.length}</div>
                      <div className="text-[11px] font-bold text-slate-300">صفحة مكتوبة</div>
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-xl font-black text-emerald-400">{totalWords}</div>
                      <div className="text-[11px] font-bold text-slate-300">كلمة مدونة</div>
                    </div>
                    <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-xl font-black text-sky-400">{totalFlashcards}</div>
                      <div className="text-[11px] font-bold text-slate-300">بطاقة حفظ</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleCover(true)}
                    className="w-full py-4 px-6 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-xl transition-transform active:scale-[0.98]"
                  >
                    <BookOpen className="w-5 h-5" />
                    <span>افتح الدفتر وتصفح الصفحات الآن</span>
                  </button>
                </div>
              </motion.div>
            ) : (
              /* OPEN ELECTRONIC BOOK STAGE (SINGLE OR 2-PAGE SPREAD) */
              <div className="relative">
                {/* Realistic Book Paper Stack Outer Frame */}
                <div
                  className={`relative rounded-3xl transition-all duration-300 ${
                    viewMode === 'spread'
                      ? 'lg:p-2 lg:bg-gradient-to-b lg:from-slate-300/70 lg:to-slate-200/80 dark:lg:from-slate-800 dark:lg:to-slate-900 lg:shadow-xl lg:border lg:border-slate-300 dark:lg:border-slate-700'
                      : ''
                  }`}
                >
                  <AnimatePresence mode="wait" custom={flipDirection}>
                    <motion.div
                      key={`${currentPage.id}_${viewMode}`}
                      custom={flipDirection}
                      variants={pageVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                      style={{ transformStyle: 'preserve-3d' }}
                      className={`grid gap-0 ${
                        viewMode === 'spread' ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
                      }`}
                    >
                      {/* PRIMARY ACTIVE SHEET (Right Page in RTL Spread, Full Width in Single) */}
                      <div
                        className={`${
                          viewMode === 'spread' ? 'lg:col-span-7 xl:col-span-7' : 'w-full'
                        } rounded-3xl ${
                          viewMode === 'spread' ? 'lg:rounded-l-xl lg:rounded-r-3xl' : ''
                        } border ${
                          isBw ? 'border-slate-900 mm-bw-mode' : activeTheme.borderClass
                        } mm-paper-${activePaper} shadow-md relative overflow-hidden`}
                        style={{ fontFamily: activeFont.cssFont }}
                      >
                        {/* Top Color Bar */}
                        <div
                          className="h-1.5 w-full"
                          style={{ backgroundColor: isBw ? '#0f172a' : activeTheme.swatch }}
                        />

                        {/* Physical Spiral Rings (Single mode left edge OR Spread inner gutter) */}
                        <div
                          className={`hidden sm:flex absolute ${
                            viewMode === 'spread'
                              ? 'lg:left-0 lg:right-auto left-0'
                              : 'left-0'
                          } top-1.5 bottom-0 w-7 border-r border-slate-200/70 dark:border-slate-800/80 flex-col justify-evenly py-10 z-10 pointer-events-none`}
                        >
                          {[...Array(7)].map((_, i) => (
                            <div
                              key={i}
                              className="w-5 h-3.5 bg-slate-200 dark:bg-slate-800 rounded-r-full border-y border-r border-slate-300 dark:border-slate-700 -ml-0.5"
                            />
                          ))}
                        </div>

                        {/* Center Spine Shadow in Spread Mode */}
                        {viewMode === 'spread' && (
                          <div className="hidden lg:block absolute left-0 top-0 bottom-0 w-10 bg-gradient-to-r from-slate-900/10 via-slate-900/5 to-transparent dark:from-black/35 pointer-events-none z-10" />
                        )}

                        <div className="sm:ml-7 p-5 sm:p-8 min-h-[580px] flex flex-col justify-between relative z-10">
                          <div className="space-y-5">
                            {/* Page Header & Actions */}
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
                              <div className="space-y-1.5 min-w-0">
                                <h2 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white flex items-center gap-2.5 flex-wrap">
                                  <span className="text-2xl sm:text-3xl shrink-0">
                                    {currentPage.icon || '📝'}
                                  </span>
                                  <span className="break-words">{currentPage.title}</span>
                                </h2>
                                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                                  <span>
                                    {CATEGORIES.find(
                                      (c) => c.id === (currentPage.category || 'general')
                                    )?.label || 'عام'}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{currentPage.date}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{countWords(currentPage.content)} كلمة</span>
                                  {currentPage.isPinned && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-amber-600 dark:text-amber-400 font-bold">
                                        مثبتة
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Sheet Toolbar Actions */}
                              <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onTogglePin(currentPage.id)}
                                  title={currentPage.isPinned ? 'إلغاء التثبيت' : 'تثبيت الصفحة'}
                                  className={`p-2 rounded-xl border text-xs font-bold transition-colors ${
                                    currentPage.isPinned
                                      ? 'bg-amber-500/15 border-amber-400 text-amber-700 dark:text-amber-300'
                                      : 'bg-white/90 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-amber-400'
                                  }`}
                                >
                                  <Pin className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={onDuplicateCurrent}
                                  title="نسخ هذه الصفحة"
                                  className="p-2 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400 transition-colors"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={onEditCurrent}
                                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-slate-800 dark:text-white font-bold text-xs transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5 text-blue-500" />
                                  <span>تعديل</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={onDeleteCurrent}
                                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 font-bold text-xs transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف</span>
                                </button>
                              </div>
                            </div>

                            {/* Live Quick Paper & Font Bar */}
                            <div className="no-print flex flex-wrap items-center justify-between gap-2 text-[11px] pb-2 border-b border-slate-200/60 dark:border-slate-800/70">
                              <div className="flex flex-wrap items-center gap-1 text-slate-500 dark:text-slate-400 font-bold">
                                <FileText className="w-3.5 h-3.5" />
                                <span>الورق:</span>
                                {PAPER_STYLES.map((ps) => (
                                  <button
                                    key={ps.id}
                                    type="button"
                                    onClick={() => onChangePaperStyleLive(ps.id)}
                                    className={`px-2 py-0.5 rounded-md transition-colors whitespace-nowrap ${
                                      activePaper === ps.id
                                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black'
                                        : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    {ps.label}
                                  </button>
                                ))}
                              </div>

                              {/* Live Font Switcher */}
                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() => setShowFontMenu((s) => !s)}
                                  className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-amber-500 font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1"
                                >
                                  <Type className="w-3.5 h-3.5 text-amber-500" />
                                  <span>الخط: {activeFont.label}</span>
                                </button>
                                {showFontMenu && (
                                  <div className="absolute left-0 top-8 z-30 w-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 space-y-1">
                                    {NOTE_FONTS.map((f) => (
                                      <button
                                        key={f.id}
                                        type="button"
                                        onClick={() => {
                                          onChangeFontLive(f.id);
                                          setShowFontMenu(false);
                                        }}
                                        style={{ fontFamily: f.cssFont }}
                                        className={`w-full text-right px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between ${
                                          activeFont.id === f.id
                                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                        }`}
                                      >
                                        <span>{f.label}</span>
                                        {activeFont.id === f.id && <Check className="w-3.5 h-3.5" />}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Rich Note Content */}
                            <div
                              className="leading-relaxed text-base md:text-lg text-slate-900 dark:text-slate-100"
                              style={{ fontFamily: activeFont.cssFont }}
                            >
                              {stripHtml(currentPage.content) ? (
                                <RichContentViewer content={currentPage.content} />
                              ) : (
                                <div className="py-10 text-center space-y-3 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl">
                                  <p className="text-sm text-slate-500 dark:text-slate-400 font-bold">
                                    هذه الورقة فارغة وجاهزة للكتابة...
                                  </p>
                                  <button
                                    type="button"
                                    onClick={onEditCurrent}
                                    className="no-print inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>ابدأ الكتابة في الصفحة</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Optional Side Margin Note Callout */}
                            {currentPage.sideNote && currentPage.sideNote.trim() && (
                              <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/25 border border-amber-300/80 dark:border-amber-800/60 space-y-1.5">
                                <div className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                  <StickyNote className="w-3.5 h-3.5" />
                                  <span>ملاحظة الهامش السريعة:</span>
                                </div>
                                <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                                  {currentPage.sideNote}
                                </p>
                              </div>
                            )}

                            {/* Quick Recall Flashcards Section inside active note */}
                            <div className="pt-5 border-t border-dashed border-slate-300 dark:border-slate-700 space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                                    <Layers className="w-4 h-4 text-amber-500" />
                                    <span>بطاقات المراجعة السريعة لهذه الصفحة</span>
                                  </h3>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                    {currentCards.length === 0
                                      ? 'أضف كلمات أو أسئلة قصيرة لتختبر نفسك بقلب البطاقة'
                                      : `أتقنت ${masteredCardsCount} من ${currentCards.length} بطاقة`}
                                  </p>
                                </div>

                                <div className="no-print flex items-center gap-2">
                                  {currentCards.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={onShuffleCards}
                                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 hover:border-amber-500"
                                    >
                                      <Shuffle className="w-3.5 h-3.5" />
                                      <span>خلط</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setIsAddingCard(!isAddingCard)}
                                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black flex items-center gap-1"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>إضافة بطاقة</span>
                                  </button>
                                </div>
                              </div>

                              {isAddingCard && (
                                <form
                                  onSubmit={onAddVocabCard}
                                  className="no-print p-4 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                                >
                                  <div className="sm:col-span-5 space-y-1">
                                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                                      الوجه الأول (الكلمة / السؤال)
                                    </label>
                                    <input
                                      type="text"
                                      required
                                      value={cardFrontInput}
                                      onChange={(e) => setCardFrontInput(e.target.value)}
                                      placeholder="مثال: Persist in"
                                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                                    />
                                  </div>
                                  <div className="sm:col-span-5 space-y-1">
                                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                                      الوجه الخلفي (المعنى / الإجابة)
                                    </label>
                                    <input
                                      type="text"
                                      required
                                      value={cardBackInput}
                                      onChange={(e) => setCardBackInput(e.target.value)}
                                      placeholder="مثال: يثابر على / يصر على"
                                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                                    />
                                  </div>
                                  <div className="sm:col-span-2 flex items-center gap-1.5">
                                    <button
                                      type="submit"
                                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center"
                                      title="حفظ البطاقة"
                                    >
                                      <Check className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setIsAddingCard(false)}
                                      className="py-2 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500"
                                      title="إلغاء"
                                    >
                                      <X className="w-4 h-4" />
                                    </button>
                                  </div>
                                </form>
                              )}

                              {currentCards.length > 0 && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {currentCards.map((card) => {
                                    const isFlipped = Boolean(flippedCardIds[card.id]);
                                    return (
                                      <div
                                        key={card.id}
                                        onClick={() =>
                                          setFlippedCardIds((prev) => ({
                                            ...prev,
                                            [card.id]: !prev[card.id],
                                          }))
                                        }
                                        className={`cursor-pointer rounded-2xl border p-4 transition-all select-none flex flex-col justify-between gap-3 ${
                                          isFlipped
                                            ? 'bg-slate-900 dark:bg-slate-800 text-white border-slate-800'
                                            : card.mastered
                                            ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800'
                                            : 'bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-800 hover:border-amber-400'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold opacity-70">
                                          <span>
                                            {isFlipped ? 'الإجابة / المعنى' : 'اضغط لقلب البطاقة'}
                                          </span>
                                          <RotateCw className="w-3 h-3" />
                                        </div>

                                        <div className="text-sm sm:text-base font-black text-center py-2 break-words">
                                          {isFlipped ? card.back : card.front}
                                        </div>

                                        <div
                                          className="no-print flex items-center justify-between pt-2 border-t border-current/10"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <button
                                            type="button"
                                            onClick={() => onToggleCardMastered(card.id)}
                                            className={`text-[11px] font-black flex items-center gap-1 ${
                                              card.mastered
                                                ? 'text-emerald-500'
                                                : isFlipped
                                                ? 'text-slate-300 hover:text-emerald-400'
                                                : 'text-slate-500 hover:text-emerald-600'
                                            }`}
                                          >
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            <span>{card.mastered ? 'تم الإتقان' : 'حدّد كمتقن'}</span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => onDeleteVocabCard(card.id)}
                                            className="text-slate-400 hover:text-rose-500 p-1"
                                            title="حذف البطاقة"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Book Sheet Footer & Page Turn Curl Controls */}
                          <div className="pt-5 mt-6 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                            <span>مفكرة مستر محمد رضوان</span>
                            <span className="tabular-nums">
                              صفحة {currentPageIndex + 1} من {Math.max(1, totalFiltered)}
                            </span>
                          </div>
                        </div>

                        {/* Interactive Bottom Corner Curl (Previous Page - Right corner in RTL) */}
                        {canGoPrev && (
                          <button
                            type="button"
                            onClick={handlePrev}
                            title="اقلب للصفحة السابقة"
                            className="no-print hidden sm:flex absolute bottom-0 right-0 w-10 h-10 bg-gradient-to-tl from-slate-300/90 via-slate-100 to-transparent dark:from-slate-700/90 dark:via-slate-800 rounded-tl-2xl items-end justify-end p-1.5 text-slate-600 dark:text-slate-300 hover:w-12 hover:h-12 transition-all z-20"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* FACING OPPOSITE PAGE IN DESKTOP 2-PAGE SPREAD VIEW */}
                      {viewMode === 'spread' && (
                        <div className="no-print hidden lg:flex lg:col-span-5 xl:col-span-5 flex-col justify-between rounded-l-3xl rounded-r-xl border border-r-0 border-slate-200 dark:border-slate-800 mm-paper-cream shadow-md relative overflow-hidden p-6">
                          {/* Center Spine Inner Shadow */}
                          <div className="absolute right-0 top-0 bottom-0 w-10 bg-gradient-to-l from-slate-900/10 via-slate-900/5 to-transparent dark:from-black/35 pointer-events-none" />

                          {facingNextPage ? (
                            <div
                              onClick={() => onSelectPage(facingNextPage.id, 1)}
                              className="cursor-pointer group flex flex-col justify-between h-full space-y-4 relative z-10 pr-3"
                              style={{ fontFamily: getFontById(facingNextPage.fontId).cssFont }}
                            >
                              <div className="space-y-4">
                                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800">
                                  <span className="text-[11px] font-black text-amber-600 dark:text-amber-400">
                                    الصفحة المقابلة ({currentPageIndex + 2}) — اضغط لفتحها
                                  </span>
                                  <span className="text-[11px] font-bold text-slate-400">
                                    {facingNextPage.date}
                                  </span>
                                </div>

                                <h3 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                                  <span>{facingNextPage.icon || '📝'}</span>
                                  <span className="line-clamp-2">{facingNextPage.title}</span>
                                </h3>

                                <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-[14] opacity-90 pointer-events-none">
                                  {stripHtml(facingNextPage.content) ? (
                                    <RichContentViewer content={facingNextPage.content} />
                                  ) : (
                                    <p className="italic text-slate-400">صفحة فارغة جاهزة للكتابة...</p>
                                  )}
                                </div>

                                {facingNextPage.sideNote && (
                                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs font-bold text-amber-900 dark:text-amber-200 line-clamp-3">
                                    📌 {facingNextPage.sideNote}
                                  </div>
                                )}
                              </div>

                              <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-slate-500">
                                <span>{countWords(facingNextPage.content)} كلمة</span>
                                <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1 font-black">
                                  <span>انتقل لهذه الصفحة</span>
                                  <ChevronLeft className="w-4 h-4" />
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center justify-center text-center h-full space-y-4 pr-3 relative z-10">
                              <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-500 flex items-center justify-center">
                                <Plus className="w-8 h-8" />
                              </div>
                              <div className="space-y-1.5 max-w-xs">
                                <h3 className="text-base font-black text-slate-900 dark:text-white">
                                  نهاية الصفحات الحالية
                                </h3>
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-relaxed">
                                  أضف صفحة جديدة الآن لتكمل الكتابة في دفترك الإلكتروني وتظهر هنا مباشرة!
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={onStartNewPage}
                                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm"
                              >
                                <Plus className="w-4 h-4" />
                                <span>إضافة صفحة جديدة</span>
                              </button>
                            </div>
                          )}

                          {/* Interactive Bottom Left Corner Curl (Next Page) */}
                          {canGoNext && (
                            <button
                              type="button"
                              onClick={handleNext}
                              title="اقلب للصفحة التالية"
                              className="hidden sm:flex absolute bottom-0 left-0 w-10 h-10 bg-gradient-to-tr from-slate-300/90 via-slate-100 to-transparent dark:from-slate-700/90 dark:via-slate-800 rounded-tr-2xl items-end justify-start p-1.5 text-slate-600 dark:text-slate-300 hover:w-12 hover:h-12 transition-all z-20"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Electronic Page Turn Deck & Quick Jump Slider */}
                {totalFiltered > 0 && (
                  <div className="no-print mt-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:px-5 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">
                      <button
                        type="button"
                        onClick={handlePrev}
                        disabled={!canGoPrev}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-35 disabled:pointer-events-none text-slate-800 dark:text-white font-black text-xs flex items-center gap-1.5 transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" />
                        <span>الصفحة السابقة</span>
                      </button>

                      <span className="text-xs font-black text-slate-700 dark:text-slate-200 tabular-nums px-2">
                        {currentPageIndex + 1} / {totalFiltered}
                      </span>

                      <button
                        type="button"
                        onClick={handleNext}
                        disabled={!canGoNext}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-35 disabled:pointer-events-none text-slate-800 dark:text-white font-black text-xs flex items-center gap-1.5 transition-colors"
                      >
                        <span>الصفحة التالية</span>
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    </div>

                    {totalFiltered > 1 && (
                      <div className="flex items-center gap-3 w-full sm:w-64">
                        <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">
                          تقليب سريع:
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={totalFiltered - 1}
                          value={currentPageIndex}
                          onChange={(e) => {
                            const nextIdx = Number(e.target.value);
                            if (!Number.isNaN(nextIdx) && filteredPages[nextIdx]) {
                              const dir = nextIdx >= currentPageIndex ? 1 : -1;
                              onSelectPage(filteredPages[nextIdx].id, dir);
                            }
                          }}
                          className="w-full accent-amber-500 cursor-pointer"
                          aria-label="شريط التنقل السريع بين صفحات الدفتر"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}
