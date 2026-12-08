'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Book,
  CheckCircle2,
  Download,
  Maximize2,
  Minimize2,
  Palette,
  PenTool,
  Pin,
  PinOff,
  Plus,
  Save,
  Search,
  Sparkles,
  StickyNote,
  Type,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import RichTextEditor from '@/components/RichTextEditor';
import DeleteConfirmationModal from '@/components/DeleteConfirmationModal';
import UndoDeleteToast from '@/components/UndoDeleteToast';
import FlipNotebookBook from '@/components/student/FlipNotebookBook';
import {
  CATEGORIES,
  NOTEBOOK_TEMPLATES,
  NOTE_FONTS,
  NOTE_ICONS,
  NOTE_THEMES,
  NoteCategory,
  NoteFontId,
  NotePage,
  NotePaperStyle,
  NotebookPrintColorMode,
  NotebookTemplatePreset,
  PAPER_STYLES,
  STUDY_LAYOUT_SNIPPETS,
  VocabCard,
  countWords,
  createSafeNoteId,
  getFontById,
  getThemeByColor,
  shuffleItems,
  stripHtml,
} from '@/components/student/notebookCatalog';
import { downloadNotePageImage } from '@/components/student/notebookImageExport';
import { useAuth } from '@/context/AuthContext';

export default function StudentNotesPage() {
  const { currentUser } = useAuth();
  const storageKey = `mr_radwan_student_notes_${currentUser?.id || 'guest'}`;

  // ZERO-STATE ENFORCED: starts completely empty, no fake mock notes!
  const [pages, setPages] = useState<NotePage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');

  // Index Filters & Electronic Book View State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'pinned' | NoteCategory>('all');
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isCoverOpen, setIsCoverOpen] = useState(true);
  const [viewMode, setViewMode] = useState<'single' | 'spread'>('spread');
  const [flipDirection, setFlipDirection] = useState<1 | -1>(1);
  const [printColorMode, setPrintColorMode] = useState<NotebookPrintColorMode>('color');
  const [isExportingImage, setIsExportingImage] = useState(false);

  // Editing state
  const [isEditing, setIsEditing] = useState(false);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editSideNote, setEditSideNote] = useState('');
  const [editColor, setEditColor] = useState(NOTE_THEMES[0].legacyValue);
  const [editIcon, setEditIcon] = useState('📝');
  const [editCategory, setEditCategory] = useState<NoteCategory>('general');
  const [editPaperStyle, setEditPaperStyle] = useState<NotePaperStyle>('english');
  const [editFontId, setEditFontId] = useState<NoteFontId>('modern');
  const [validationError, setValidationError] = useState('');

  // Flashcards State inside active note
  const [isAddingCard, setIsAddingCard] = useState(false);
  const [cardFrontInput, setCardFrontInput] = useState('');
  const [cardBackInput, setCardBackInput] = useState('');
  const [flippedCardIds, setFlippedCardIds] = useState<Record<string, boolean>>({});

  // Deletion & 5-Second Undo State
  const [itemToDelete, setItemToDelete] = useState<NotePage | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [pendingDeletedItem, setPendingDeletedItem] = useState<{ item: NotePage; index: number } | null>(null);
  const [isUndoToastOpen, setIsUndoToastOpen] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState('');

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = (msg: string) => {
    setNotificationMsg(msg);
    setTimeout(() => setNotificationMsg(''), 3200);
  };

  // Load notes from user-scoped localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setPages(parsed);
          if (parsed.length > 0) {
            setSelectedNoteId(parsed[0].id);
          }
          return;
        }
      }
      setPages([]);
    } catch (e) {
      console.warn('Could not read stored notes:', e);
    } finally {
      setLoading(false);
    }
  }, [storageKey]);

  const persistPages = (newPages: NotePage[]) => {
    setPages(newPages);
    try {
      localStorage.setItem(storageKey, JSON.stringify(newPages));
    } catch (e) {
      console.warn('Could not persist notes:', e);
    }
  };

  // Sorted & Filtered Index List (Pinned first)
  const filteredPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...pages]
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return 0;
      })
      .filter((p) => {
        if (categoryFilter === 'pinned' && !p.isPinned) return false;
        if (
          categoryFilter !== 'all' &&
          categoryFilter !== 'pinned' &&
          (p.category || 'general') !== categoryFilter
        ) {
          return false;
        }
        if (!q) return true;
        const inTitle = p.title.toLowerCase().includes(q);
        const inBody = stripHtml(p.content).toLowerCase().includes(q);
        const inSide = (p.sideNote || '').toLowerCase().includes(q);
        const inCards = (p.vocabCards || []).some(
          (c) => c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q)
        );
        return inTitle || inBody || inSide || inCards;
      });
  }, [pages, searchQuery, categoryFilter]);

  const currentPageIndex = useMemo(() => {
    const idx = filteredPages.findIndex((p) => p.id === selectedNoteId);
    return idx >= 0 ? idx : 0;
  }, [filteredPages, selectedNoteId]);

  const currentPage = useMemo(() => {
    return (
      pages.find((p) => p.id === selectedNoteId) ||
      filteredPages[0] ||
      pages[0] ||
      null
    );
  }, [pages, filteredPages, selectedNoteId]);

  const totalWordsAcrossNotebook = useMemo(
    () => pages.reduce((sum, p) => sum + countWords(p.content), 0),
    [pages]
  );

  const handleSelectPage = (pageId: string, dir?: 1 | -1) => {
    if (dir) {
      setFlipDirection(dir);
    } else {
      const targetIdx = filteredPages.findIndex((p) => p.id === pageId);
      setFlipDirection(targetIdx >= currentPageIndex ? 1 : -1);
    }
    setSelectedNoteId(pageId);
    setIsEditing(false);
    setIsCreatingNew(false);
    setFlippedCardIds({});
    setIsCoverOpen(true);
  };

  const applyTemplatePreset = (preset: NotebookTemplatePreset) => {
    const theme = NOTE_THEMES[preset.colorIndex] || NOTE_THEMES[0];
    setEditTitle(preset.suggestedTitle);
    setEditContent(preset.html);
    setEditSideNote(preset.sideNote);
    setEditColor(theme.legacyValue);
    setEditIcon(preset.icon);
    setEditCategory(preset.category);
    setEditPaperStyle(preset.paperStyle);
    setEditFontId(preset.fontId);
    setValidationError('');
  };

  const startNewPage = () => {
    setEditTitle('');
    setEditContent('');
    setEditSideNote('');
    setEditColor(NOTE_THEMES[0].legacyValue);
    setEditIcon('📝');
    setEditCategory('general');
    setEditPaperStyle('english');
    setEditFontId('modern');
    setValidationError('');
    setIsCreatingNew(true);
    setIsEditing(true);
    setIsCoverOpen(true);
  };

  const editCurrentPage = () => {
    if (!currentPage) return;
    setEditTitle(currentPage.title);
    setEditContent(currentPage.content);
    setEditSideNote(currentPage.sideNote || '');
    setEditColor(currentPage.color || NOTE_THEMES[0].legacyValue);
    setEditIcon(currentPage.icon || '📝');
    setEditCategory(currentPage.category || 'general');
    setEditPaperStyle(currentPage.paperStyle || 'english');
    setEditFontId(currentPage.fontId || 'modern');
    setValidationError('');
    setIsCreatingNew(false);
    setIsEditing(true);
    setIsCoverOpen(true);
  };

  const handleInsertSnippet = (snippetHtml: string) => {
    setEditContent((prev) => `${prev || ''}${snippetHtml}`);
  };

  const savePage = () => {
    if (!editTitle.trim()) {
      setValidationError('يرجى كتابة عنوان للصفحة أولاً قبل الحفظ');
      return;
    }
    setValidationError('');
    const themeObj = getThemeByColor(editColor);

    if (!isCreatingNew && currentPage) {
      const updated = pages.map((p) =>
        p.id === currentPage.id
          ? {
              ...p,
              title: editTitle.trim(),
              content: editContent,
              sideNote: editSideNote.trim() || undefined,
              color: editColor,
              accentHex: themeObj.swatch,
              icon: editIcon,
              category: editCategory,
              paperStyle: editPaperStyle,
              fontId: editFontId,
              updatedAt: new Date().toISOString(),
            }
          : p
      );
      persistPages(updated);
      setSelectedNoteId(currentPage.id);
      showNotice('تم حفظ تعديلات الصفحة في دفترك الإلكتروني بنجاح');
    } else {
      const newPage: NotePage = {
        id: createSafeNoteId('note'),
        title: editTitle.trim(),
        content: editContent,
        sideNote: editSideNote.trim() || undefined,
        color: editColor,
        accentHex: themeObj.swatch,
        icon: editIcon,
        category: editCategory,
        paperStyle: editPaperStyle,
        fontId: editFontId,
        isPinned: false,
        vocabCards: [],
        date: new Date().toLocaleDateString('ar-EG', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        updatedAt: new Date().toISOString(),
      };
      const updated = [newPage, ...pages];
      persistPages(updated);
      setSelectedNoteId(newPage.id);
      setFlipDirection(-1);
      showNotice('تمت إضافة الصفحة الجديدة إلى دفترك بنجاح');
    }

    setIsEditing(false);
    setIsCreatingNew(false);
    setIsCoverOpen(true);
  };

  const handleTogglePin = (noteId: string) => {
    const updated = pages.map((p) =>
      p.id === noteId ? { ...p, isPinned: !p.isPinned } : p
    );
    persistPages(updated);
  };

  const handleChangePaperStyleLive = (style: NotePaperStyle) => {
    if (!currentPage) return;
    const updated = pages.map((p) =>
      p.id === currentPage.id ? { ...p, paperStyle: style } : p
    );
    persistPages(updated);
  };

  const handleChangeFontLive = (fontId: NoteFontId) => {
    if (!currentPage) return;
    const updated = pages.map((p) =>
      p.id === currentPage.id ? { ...p, fontId } : p
    );
    persistPages(updated);
  };

  const handleDuplicateCurrentPage = () => {
    if (!currentPage) return;
    const clone: NotePage = {
      ...currentPage,
      id: createSafeNoteId('note_copy'),
      title: `${currentPage.title} (نسخة)`,
      isPinned: false,
      date: new Date().toLocaleDateString('ar-EG', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
      updatedAt: new Date().toISOString(),
    };
    const updated = [clone, ...pages];
    persistPages(updated);
    setSelectedNoteId(clone.id);
    showNotice('تم نسخ صفحة الملاحظة بنجاح');
  };

  // Flashcards inside active note
  const handleAddVocabCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPage || !cardFrontInput.trim() || !cardBackInput.trim()) return;
    const newCard: VocabCard = {
      id: createSafeNoteId('fc'),
      front: cardFrontInput.trim(),
      back: cardBackInput.trim(),
      mastered: false,
    };
    const updated = pages.map((p) =>
      p.id === currentPage.id
        ? { ...p, vocabCards: [...(p.vocabCards || []), newCard] }
        : p
    );
    persistPages(updated);
    setCardFrontInput('');
    setCardBackInput('');
    setIsAddingCard(false);
  };

  const handleToggleCardMastered = (cardId: string) => {
    if (!currentPage) return;
    const updated = pages.map((p) =>
      p.id === currentPage.id
        ? {
            ...p,
            vocabCards: (p.vocabCards || []).map((c) =>
              c.id === cardId ? { ...c, mastered: !c.mastered } : c
            ),
          }
        : p
    );
    persistPages(updated);
  };

  const handleDeleteVocabCard = (cardId: string) => {
    if (!currentPage) return;
    const updated = pages.map((p) =>
      p.id === currentPage.id
        ? {
            ...p,
            vocabCards: (p.vocabCards || []).filter((c) => c.id !== cardId),
          }
        : p
    );
    persistPages(updated);
  };

  const handleShuffleCards = () => {
    if (!currentPage || !currentPage.vocabCards || currentPage.vocabCards.length < 2) return;
    const shuffled = shuffleItems(currentPage.vocabCards);
    const updated = pages.map((p) =>
      p.id === currentPage.id ? { ...p, vocabCards: shuffled } : p
    );
    persistPages(updated);
    setFlippedCardIds({});
  };

  // Export & Print handlers
  const handleDownloadImage = async (mode: NotebookPrintColorMode) => {
    if (!currentPage) return;
    setIsExportingImage(true);
    try {
      await downloadNotePageImage(currentPage, mode, {
        studentName: currentUser?.fullName,
        pageNumber: currentPageIndex + 1,
        totalPages: Math.max(1, filteredPages.length),
      });
      showNotice(
        mode === 'bw'
          ? 'تم تنزيل الصفحة كصورة أبيض وأسود جاهزة للطباعة'
          : 'تم تنزيل الصفحة كصورة ملونة عالية الدقة'
      );
    } finally {
      setIsExportingImage(false);
    }
  };

  const handlePrintMode = (mode: NotebookPrintColorMode) => {
    const prevMode = printColorMode;
    setPrintColorMode(mode);
    setIsCoverOpen(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => setPrintColorMode(prevMode), 300);
    }, 120);
  };

  // JSON Backup Export & Import
  const handleExportJsonBackup = () => {
    if (pages.length === 0) return;
    const payload = {
      platform: 'Easy English - Mr. Mohamed Radwan',
      exportedAt: new Date().toISOString(),
      pages,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notebook-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotice('تم تنزيل نسخة احتياطية كاملة من دفترك الإلكتروني');
  };

  const handleImportJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawArr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.pages) ? parsed.pages : null;
      if (!rawArr || rawArr.length === 0) {
        showNotice('الملف لا يحتوي على صفحات صالحة للاستيراد');
        return;
      }
      const existingIds = new Set(pages.map((p) => p.id));
      const imported: NotePage[] = [];
      for (const item of rawArr.slice(0, 200)) {
        if (!item || typeof item !== 'object' || typeof item.title !== 'string') continue;
        const cleanId =
          typeof item.id === 'string' && !existingIds.has(item.id)
            ? item.id.slice(0, 80)
            : createSafeNoteId('imp');
        existingIds.add(cleanId);
        imported.push({
          id: cleanId,
          title: item.title.slice(0, 180),
          content: typeof item.content === 'string' ? item.content.slice(0, 120000) : '',
          sideNote: typeof item.sideNote === 'string' ? item.sideNote.slice(0, 2000) : undefined,
          color: typeof item.color === 'string' ? item.color : NOTE_THEMES[0].legacyValue,
          accentHex: typeof item.accentHex === 'string' ? item.accentHex : NOTE_THEMES[0].swatch,
          icon: typeof item.icon === 'string' ? item.icon.slice(0, 8) : '📝',
          date:
            typeof item.date === 'string'
              ? item.date.slice(0, 60)
              : new Date().toLocaleDateString('ar-EG'),
          category: CATEGORIES.some((c) => c.id === item.category) ? item.category : 'general',
          paperStyle: PAPER_STYLES.some((p) => p.id === item.paperStyle) ? item.paperStyle : 'english',
          fontId: NOTE_FONTS.some((f) => f.id === item.fontId) ? item.fontId : 'modern',
          isPinned: Boolean(item.isPinned),
          vocabCards: Array.isArray(item.vocabCards)
            ? item.vocabCards
                .filter((c: any) => c && typeof c.front === 'string' && typeof c.back === 'string')
                .slice(0, 60)
                .map((c: any) => ({
                  id: createSafeNoteId('fc'),
                  front: c.front.slice(0, 200),
                  back: c.back.slice(0, 300),
                  mastered: Boolean(c.mastered),
                }))
            : [],
          updatedAt: new Date().toISOString(),
        });
      }
      if (imported.length === 0) {
        showNotice('تعذر قراءة صفحات صالحة من هذا الملف');
        return;
      }
      const merged = [...imported, ...pages];
      persistPages(merged);
      setSelectedNoteId(imported[0].id);
      setIsCoverOpen(true);
      showNotice(`تم استيراد ${imported.length} صفحة إلى دفترك بنجاح`);
    } catch {
      showNotice('تعذر قراءة ملف النسخة الاحتياطية؛ تأكد أنه ملف JSON صحيح');
    }
  };

  // Delete & 5-Second Undo
  const requestDeletePage = () => {
    if (!currentPage) return;
    setItemToDelete(currentPage);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = () => {
    if (!itemToDelete) return;
    const target = itemToDelete;
    const originalIndex = pages.findIndex((p) => p.id === target.id);
    setIsDeleteModalOpen(false);
    setItemToDelete(null);

    const updated = pages.filter((p) => p.id !== target.id);
    persistPages(updated);
    if (updated.length > 0) {
      setSelectedNoteId(updated[Math.min(originalIndex, updated.length - 1)].id);
    } else {
      setSelectedNoteId('');
    }

    setPendingDeletedItem({ item: target, index: originalIndex });
    setIsUndoToastOpen(true);
  };

  const handleUndoDelete = () => {
    if (!pendingDeletedItem) return;
    const { item, index } = pendingDeletedItem;
    const restored = [...pages];
    restored.splice(Math.min(index, restored.length), 0, item);
    persistPages(restored);
    setSelectedNoteId(item.id);
    setPendingDeletedItem(null);
    setIsUndoToastOpen(false);
    showNotice('تم التراجع عن حذف الملاحظة بنجاح');
  };

  const handlePermanentDeleteExpire = () => {
    setPendingDeletedItem(null);
    setIsUndoToastOpen(false);
    showNotice('تم حذف الملاحظة نهائياً من دفترك');
  };

  const activeTheme = getThemeByColor(isEditing ? editColor : currentPage?.color);
  const activePaper = isEditing ? editPaperStyle : currentPage?.paperStyle || 'english';
  const activeFont = getFontById(isEditing ? editFontId : currentPage?.fontId);

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto flex flex-col gap-6" dir="rtl">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportJsonBackup}
        className="hidden"
      />

      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <span>الدفتر الإلكتروني التفاعلي</span>
            <PenTool className="w-6 h-6 text-amber-500" />
          </h1>
          <p className="text-slate-500 dark:text-slate-400 font-medium text-sm">
            دفتر حقيقي إلكتروني يتقلب بواقعية لتدوين القواعد، الكلمات، ملاحظات الهامش، وبطاقات الحفظ مع تنزيل وطباعة احترافية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pages.length > 0 && !isEditing && (
            <>
              <button
                type="button"
                onClick={() => setIsFocusMode((f) => !f)}
                className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-500/60 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {isFocusMode ? (
                  <>
                    <Minimize2 className="w-4 h-4 text-amber-500" />
                    <span>إظهار الفهرس</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4 text-amber-500" />
                    <span>ملء شاشة الدفتر</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportJsonBackup}
                className="px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title="حفظ نسخة احتياطية JSON"
              >
                <Download className="w-4 h-4 text-emerald-500" />
                <span>نسخة احتياطية</span>
              </button>

              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-500 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title="استيراد نسخة احتياطية JSON"
              >
                <Upload className="w-4 h-4 text-sky-500" />
                <span>استيراد</span>
              </button>
            </>
          )}

          {!isEditing && (
            <button
              type="button"
              onClick={startNewPage}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-transform active:scale-95 shadow-sm whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>صفحة جديدة</span>
            </button>
          )}
        </div>
      </div>

      {/* Notification Banner */}
      {notificationMsg && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="no-print p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-black flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{notificationMsg}</span>
        </motion.div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="min-h-[420px] flex items-center justify-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
          <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : pages.length === 0 && !isEditing ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-10 md:p-16 text-center space-y-5">
          <div className="w-20 h-20 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mx-auto">
            <Book className="w-10 h-10" />
          </div>
          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white">
              دفترك الإلكتروني جاهز لأول صفحة
            </h2>
            <p className="text-slate-500 dark:text-slate-400 font-medium text-sm leading-relaxed">
              ابدأ بكتابة أول صفحة بحرية كاملة أو اختر قالباً دراسياً، ثم قلّب صفحات دفترك وحمّلها كصور للطباعة بالألوان أو أبيض وأسود.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={startNewPage}
              className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-slate-950 px-6 py-3 rounded-xl font-black text-sm transition-transform active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة أول صفحة ملاحظات</span>
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white px-5 py-3 rounded-xl font-bold text-sm transition-colors"
            >
              <Upload className="w-4 h-4 text-sky-500" />
              <span>استيراد نسخة محفوظة</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Smart Index Sidebar */}
          {!isFocusMode && (
            <aside className="no-print lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث في صفحات الدفتر..."
                  className="w-full pr-10 pl-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'الكل' },
                  { id: 'pinned', label: 'المثبتة' },
                  ...CATEGORIES.map((c) => ({ id: c.id, label: c.label.split(' ')[0] })),
                ].map((tab) => {
                  const active = categoryFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategoryFilter(tab.id as 'all' | 'pinned' | NoteCategory)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 px-1 tabular-nums border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <span>{filteredPages.length} صفحة</span>
                <span>{totalWordsAcrossNotebook} كلمة إجمالاً</span>
              </div>

              <div className="space-y-2 max-h-[540px] overflow-y-auto custom-scrollbar pl-1">
                {filteredPages.length === 0 ? (
                  <div className="text-center py-8 text-xs font-bold text-slate-400">
                    لا توجد صفحات تطابق البحث الحالي
                  </div>
                ) : (
                  filteredPages.map((note, idx) => {
                    const isActive = currentPage?.id === note.id && !isCreatingNew;
                    const theme = getThemeByColor(note.color);
                    const catLabel =
                      CATEGORIES.find((c) => c.id === (note.category || 'general'))?.label.split(' ')[0] || 'عام';
                    const words = countWords(note.content);
                    const cardsLen = note.vocabCards?.length || 0;

                    return (
                      <div
                        key={note.id}
                        className={`rounded-2xl border p-3 transition-all cursor-pointer flex items-start justify-between gap-2 ${
                          isActive
                            ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-400 dark:border-amber-700'
                            : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                        onClick={() => handleSelectPage(note.id)}
                      >
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <span
                            className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                            style={{ backgroundColor: note.accentHex || theme.swatch }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-black text-slate-400 tabular-nums shrink-0">
                                {idx + 1}.
                              </span>
                              <span className="text-sm leading-none shrink-0">{note.icon || '📝'}</span>
                              <h3 className="text-xs font-black text-slate-900 dark:text-white truncate">
                                {note.title}
                              </h3>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>{catLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span>{words} كلمة</span>
                              {cardsLen > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{cardsLen} بطاقة</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePin(note.id);
                          }}
                          title={note.isPinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'}
                          className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                            note.isPinned
                              ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
                              : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                          }`}
                        >
                          {note.isPinned ? (
                            <Pin className="w-3.5 h-3.5" />
                          ) : (
                            <PinOff className="w-3.5 h-3.5 opacity-60" />
                          )}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
          )}

          {/* Main Book Stage OR Interactive Writing Studio */}
          <section className={isFocusMode ? 'lg:col-span-12 w-full' : 'lg:col-span-9'}>
            {isEditing ? (
              <div
                className={`rounded-3xl border ${activeTheme.borderClass} mm-paper-${activePaper} shadow-md relative overflow-hidden`}
                style={{ fontFamily: activeFont.cssFont }}
              >
                <div className="h-1.5 w-full" style={{ backgroundColor: activeTheme.swatch }} />

                <div className="p-5 sm:p-8 space-y-5">
                  {validationError && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-black flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{validationError}</span>
                    </div>
                  )}

                  {/* Quick Templates Selector when creating new page */}
                  {isCreatingNew && (
                    <div className="space-y-2 pb-4 border-b border-slate-200/80 dark:border-slate-800">
                      <span className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-amber-500" />
                        <span>ابدأ بصفحة فارغة أو اختر قالباً تنظيمياً سريعاً:</span>
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
                        {NOTEBOOK_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => applyTemplatePreset(tpl)}
                            className="p-2.5 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-right space-y-0.5 transition-colors"
                          >
                            <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{tpl.icon}</span>
                              <span className="truncate">{tpl.label}</span>
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2">
                              {tpl.description}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Title & Icon */}
                  <div className="space-y-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
                    <div className="flex flex-wrap gap-1.5">
                      {NOTE_ICONS.map((ic) => (
                        <button
                          key={ic}
                          type="button"
                          onClick={() => setEditIcon(ic)}
                          className={`w-8 h-8 rounded-xl text-base flex items-center justify-center transition-transform ${
                            editIcon === ic
                              ? 'bg-amber-500/20 ring-2 ring-amber-500 scale-105'
                              : 'bg-white/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:scale-105'
                          }`}
                        >
                          {ic}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      required
                      placeholder="عنوان الصفحة (مثال: قواعد Unit 3 أو أهم كلمات التراجم)..."
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full text-xl md:text-2xl font-black bg-transparent border-b-2 border-slate-300 dark:border-slate-700 focus:border-amber-500 outline-none pb-2 text-slate-900 dark:text-white placeholder:text-slate-400"
                    />
                  </div>

                  {/* Category, Theme Color, Paper Texture & Font */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white/85 dark:bg-slate-900/85 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <span className="text-xs font-black text-slate-700 dark:text-slate-300 block">
                          تصنيف الصفحة:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {CATEGORIES.map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setEditCategory(cat.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                editCategory === cat.id
                                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {cat.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <span className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <Type className="w-3.5 h-3.5 text-amber-500" />
                          <span>خط الكتابة داخل الصفحة:</span>
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {NOTE_FONTS.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setEditFontId(f.id)}
                              style={{ fontFamily: f.cssFont }}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                                editFontId === f.id
                                  ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <Palette className="w-3.5 h-3.5 text-amber-500" />
                          <span>لون شريط الصفحة:</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {NOTE_THEMES.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              title={t.label}
                              onClick={() => setEditColor(t.legacyValue)}
                              className={`w-5 h-5 rounded-full border-2 transition-transform ${
                                editColor === t.legacyValue
                                  ? 'scale-125 border-slate-900 dark:border-white'
                                  : 'border-transparent'
                              }`}
                              style={{ backgroundColor: t.swatch }}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <span className="text-xs font-black text-slate-700 dark:text-slate-300 block">
                          نوع الورق:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {PAPER_STYLES.map((ps) => (
                            <button
                              key={ps.id}
                              type="button"
                              onClick={() => setEditPaperStyle(ps.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                editPaperStyle === ps.id
                                  ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {ps.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Quick Snippets */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                      أدوات تنظيم جاهزة للإدراج داخل الصفحة (اختياري):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {STUDY_LAYOUT_SNIPPETS.map((sn) => (
                        <button
                          key={sn.id}
                          type="button"
                          onClick={() => handleInsertSnippet(sn.html)}
                          className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          {sn.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rich Text Editor */}
                  <RichTextEditor
                    value={editContent}
                    onChange={setEditContent}
                    placeholder="ابدأ بالكتابة بحرية هنا..."
                    minHeight="min-h-[260px]"
                    showStickers={true}
                    showAnimations={true}
                  />

                  {/* Side Margin Note Input */}
                  <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-300/70 dark:border-amber-800/60 space-y-2">
                    <label className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <StickyNote className="w-3.5 h-3.5" />
                      <span>ملاحظة الهامش السريعة / فكرة الامتحان (اختياري):</span>
                    </label>
                    <textarea
                      rows={2}
                      value={editSideNote}
                      onChange={(e) => setEditSideNote(e.target.value)}
                      placeholder="اكتب تلخيصاً سريعاً أو تركة مهمة تتذكرها فور فتح هذه الصفحة..."
                      className="w-full px-3.5 py-2 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-amber-200 dark:border-amber-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  {/* Save / Cancel */}
                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200/80 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditing(false);
                        setIsCreatingNew(false);
                      }}
                      className="px-5 py-2.5 rounded-xl font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs transition-colors"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={savePage}
                      className="px-6 py-2.5 rounded-xl font-black bg-amber-500 hover:bg-amber-600 text-slate-950 transition-transform active:scale-95 flex items-center gap-2 text-xs shadow-sm"
                    >
                      <Save className="w-4 h-4" />
                      <span>حفظ الصفحة</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : currentPage ? (
              <FlipNotebookBook
                pages={pages}
                filteredPages={filteredPages}
                currentPage={currentPage}
                currentPageIndex={currentPageIndex}
                studentName={currentUser?.fullName}
                isCoverOpen={isCoverOpen}
                onToggleCover={setIsCoverOpen}
                viewMode={viewMode}
                onChangeViewMode={setViewMode}
                printColorMode={printColorMode}
                onChangePrintColorMode={setPrintColorMode}
                onSelectPage={handleSelectPage}
                flipDirection={flipDirection}
                onEditCurrent={editCurrentPage}
                onDuplicateCurrent={handleDuplicateCurrentPage}
                onDeleteCurrent={requestDeletePage}
                onTogglePin={handleTogglePin}
                onChangePaperStyleLive={handleChangePaperStyleLive}
                onChangeFontLive={handleChangeFontLive}
                onStartNewPage={startNewPage}
                onDownloadImage={handleDownloadImage}
                onPrintMode={handlePrintMode}
                isExportingImage={isExportingImage}
                isAddingCard={isAddingCard}
                setIsAddingCard={setIsAddingCard}
                cardFrontInput={cardFrontInput}
                setCardFrontInput={setCardFrontInput}
                cardBackInput={cardBackInput}
                setCardBackInput={setCardBackInput}
                flippedCardIds={flippedCardIds}
                setFlippedCardIds={setFlippedCardIds}
                onAddVocabCard={handleAddVocabCard}
                onToggleCardMastered={handleToggleCardMastered}
                onDeleteVocabCard={handleDeleteVocabCard}
                onShuffleCards={handleShuffleCards}
              />
            ) : null}
          </section>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setItemToDelete(null);
        }}
        onConfirm={handleConfirmDelete}
        title="تأكيد حذف صفحة الملاحظات"
        itemType="الملاحظة"
        itemName={itemToDelete?.title || ''}
        warningNote="سيتم إزالة الصفحة من دفترك، ويمكنك التراجع خلال 5 ثوانٍ قبل الحذف النهائي."
      />

      {/* 5-Second Undo Toast */}
      <UndoDeleteToast
        isOpen={isUndoToastOpen}
        itemName={pendingDeletedItem?.item.title || 'صفحة الملاحظات'}
        durationSeconds={5}
        onUndo={handleUndoDelete}
        onExpire={handlePermanentDeleteExpire}
        onDismiss={handlePermanentDeleteExpire}
      />
    </div>
  );
}
