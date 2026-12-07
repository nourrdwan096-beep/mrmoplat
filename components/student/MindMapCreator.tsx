'use client';

import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Printer,
  Edit3,
  Maximize2,
  Minimize2,
  Layers,
  Type,
  Copy,
  Check,
  X,
  BookOpen,
  SlidersHorizontal,
  Shapes,
  CheckSquare,
  Square,
  PenTool,
  Calendar,
  User,
  ZoomIn,
  ZoomOut,
  Download,
  Upload,
  Image as ImageIcon,
  LayoutTemplate,
  ChevronDown,
  Contrast,
  Palette,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import DeleteConfirmationModal from '@/components/DeleteConfirmationModal';
import {
  ACADEMIC_TRACKS,
  EMOJI_PICKER_LIST,
  MIND_MAP_FONTS,
  MIND_MAP_STARTER_TEMPLATES,
  MindMapBranchItem,
  MindMapDocument,
  MindMapPaperStyle,
  MindMapPrintColorMode,
  MindMapScope,
  MindMapShape,
  MindMapStarterTemplate,
  MindMapSubjectNode,
  SUBJECT_PALETTES,
  buildDocumentFromTemplate,
  createSafeId,
  getPaletteById,
} from './mindMapCatalog';
import { SubjectNodeCard } from './MindMapBranchRenderer';
import BranchItemEditorModal from './BranchItemEditorModal';
import MindMapShapesGallery, {
  MIND_MAP_SHAPE_ITEMS,
} from './MindMapShapesGallery';
import { downloadMindMapImage } from './mindMapImageExport';

interface SvgConnectorPath {
  id: string;
  d: string;
  sketchD: string;
  straightD: string;
  hierarchicalD: string;
  color: string;
  dotX: number;
  dotY: number;
}

const SCOPE_LABELS: Record<MindMapScope, string> = {
  daily: 'خطة يومية',
  weekly: 'خطة أسبوعية',
  monthly: 'خطة شهرية',
};

const PAPER_LABELS: { id: MindMapPaperStyle; label: string }[] = [
  { id: 'cream', label: 'ورق كراسة دافئ' },
  { id: 'grid', label: 'مربعات رسم بياني' },
  { id: 'ruled', label: 'سطور دفتر' },
  { id: 'english', label: 'ورق كراسة إنجليزي' },
  { id: 'dots', label: 'نقاط نقطية' },
  { id: 'plain', label: 'أبيض ناصع' },
];

const TEMPLATE_CATEGORY_LABELS: Record<MindMapStarterTemplate['category'], string> = {
  blank: 'بداية من الصفر',
  english: 'مخصص للإنجليزي',
  revision: 'مراجعة وامتحانات',
  planning: 'تنظيم وجدولة',
};

function createBlankDocument(studentName: string, title?: string): MindMapDocument {
  return {
    id: createSafeId('mm'),
    title: title || 'خطتي للمذاكرة',
    studentName: studentName || 'طالب المنصة',
    scope: 'weekly',
    trackId: 'science_bio',
    shape: 'sketchbook',
    fontId: 'marhey_caveat',
    paper: 'cream',
    motto: 'خطوة صغيرة كل يوم .. تصنع فرقاً كبيراً',
    showCheckboxesInPrint: true,
    printColorMode: 'color',
    subjects: [],
    updatedAt: new Date().toISOString(),
  };
}

function guessEmojiForSubjectName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('انجليز') || lower.includes('إنجليز') || lower.includes('english')) return '🇬🇧';
  if (lower.includes('فيزياء') || lower.includes('physics')) return '⚛️';
  if (lower.includes('كيمياء') || lower.includes('chem')) return '🧪';
  if (lower.includes('أحياء') || lower.includes('احياء') || lower.includes('bio')) return '🧬';
  if (lower.includes('رياض') || lower.includes('جبر') || lower.includes('هندس') || lower.includes('math')) return '📐';
  if (lower.includes('عرب') || lower.includes('نحو') || lower.includes('بلاغ')) return '🪶';
  if (lower.includes('قرآن') || lower.includes('فقه') || lower.includes('تفسير') || lower.includes('حديث')) return '📖';
  if (lower.includes('تاريخ')) return '🏛️';
  if (lower.includes('جغراف')) return '🗺️';
  if (lower.includes('فلسف') || lower.includes('نفس')) return '🧠';
  if (lower.includes('جيولوج')) return '🪨';
  if (lower.includes('علوم')) return '🔬';
  if (lower.includes('حاسب') || lower.includes('تكنولوج') || lower.includes('برمج')) return '💻';
  return '📘';
}

export default function MindMapCreator() {
  const { currentUser } = useAuth();
  const userId = currentUser?.id || 'guest';
  const storageKey = `mr_radwan_mind_maps_v2_${userId}`;
  const studentDefaultName = currentUser?.fullName || 'طالب المنصة';

  const [documents, setDocuments] = useState<MindMapDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string>('');
  const [isLoaded, setIsLoaded] = useState(false);

  // Studio Drawer Tabs
  const [activeStudioPanel, setActiveStudioPanel] = useState<
    'none' | 'templates' | 'tracks' | 'fonts' | 'paper'
  >('none');

  // Modals & Menus
  const [isShapesGalleryOpen, setIsShapesGalleryOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoom, setZoom] = useState<number>(1);
  const [toastMsg, setToastMsg] = useState('');

  // Quick Subject Line Input on Empty Canvas
  const [quickSubjectsLine, setQuickSubjectsLine] = useState('');

  // Add / Edit Subject Modal
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<MindMapSubjectNode | null>(
    null
  );
  const [subjNameInput, setSubjNameInput] = useState('');
  const [subjEmojiInput, setSubjEmojiInput] = useState('📘');
  const [subjColorInput, setSubjColorInput] = useState('sky');

  // Enhanced New Map Wizard Modal
  const [isNewMapModalOpen, setIsNewMapModalOpen] = useState(false);
  const [newMapTab, setNewMapTab] = useState<'scratch' | 'templates' | 'tracks'>('scratch');
  const [newMapTitleInput, setNewMapTitleInput] = useState('');
  const [newMapSubjectsInput, setNewMapSubjectsInput] = useState('');
  const [newMapScope, setNewMapScope] = useState<MindMapScope>('weekly');
  const [newMapShape, setNewMapShape] = useState<MindMapShape>('sketchbook');

  // Branch Item Style & Sub-Branch Modal
  const [stylerTarget, setStylerTarget] = useState<{
    subjectId: string;
    subjectName: string;
    item: MindMapBranchItem;
  } | null>(null);

  // Delete Confirmation State (zero browser confirm())
  const [deleteTarget, setDeleteTarget] = useState<
    | { type: 'map'; doc: MindMapDocument }
    | { type: 'subject'; subject: MindMapSubjectNode }
    | null
  >(null);

  // DOM Refs for Dynamic SVG Connectors
  const workspaceWrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const centerHubRef = useRef<HTMLDivElement>(null);
  const cardRefsMap = useRef<Record<string, HTMLDivElement | null>>({});
  const importFileRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [connectors, setConnectors] = useState<SvgConnectorPath[]>([]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3400);
  }, []);

  // Close export popover when clicking outside
  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isExportMenuOpen]);

  // Load saved maps for this specific student
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setDocuments(parsed);
          setActiveDocId(parsed[0].id);
          setIsLoaded(true);
          return;
        }
      }
      const starter = createBlankDocument(studentDefaultName);
      setDocuments([starter]);
      setActiveDocId(starter.id);
      localStorage.setItem(storageKey, JSON.stringify([starter]));
    } catch {
      const starter = createBlankDocument(studentDefaultName);
      setDocuments([starter]);
      setActiveDocId(starter.id);
    } finally {
      setIsLoaded(true);
    }
  }, [storageKey, studentDefaultName]);

  // Persist helper
  const saveDocuments = useCallback(
    (nextDocs: MindMapDocument[]) => {
      setDocuments(nextDocs);
      try {
        localStorage.setItem(storageKey, JSON.stringify(nextDocs));
      } catch (e) {
        console.warn('Failed to save mind maps:', e);
      }
    },
    [storageKey]
  );

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) || documents[0] || null,
    [documents, activeDocId]
  );

  const printColorMode: MindMapPrintColorMode = activeDoc?.printColorMode || 'color';
  const isBwMode = printColorMode === 'bw';

  // Sync student name if still placeholder when user loads
  useEffect(() => {
    if (
      isLoaded &&
      activeDoc &&
      currentUser?.fullName &&
      activeDoc.studentName === 'طالب المنصة'
    ) {
      const updated = documents.map((d) =>
        d.studentName === 'طالب المنصة'
          ? { ...d, studentName: currentUser.fullName }
          : d
      );
      saveDocuments(updated);
    }
  }, [isLoaded, activeDoc, currentUser?.fullName, documents, saveDocuments]);

  const updateActiveDoc = useCallback(
    (updater: (doc: MindMapDocument) => MindMapDocument) => {
      if (!activeDoc) return;
      const next = documents.map((d) =>
        d.id === activeDoc.id
          ? { ...updater(d), updatedAt: new Date().toISOString() }
          : d
      );
      saveDocuments(next);
    },
    [activeDoc, documents, saveDocuments]
  );

  // Split subjects symmetrically into Right Column and Left Column for radial tree layouts
  const { rightSubjects, leftSubjects } = useMemo(() => {
    if (!activeDoc) return { rightSubjects: [], leftSubjects: [] };
    const right: MindMapSubjectNode[] = [];
    const left: MindMapSubjectNode[] = [];
    activeDoc.subjects.forEach((s, idx) => {
      if (idx % 2 === 0) right.push(s);
      else left.push(s);
    });
    return { rightSubjects: right, leftSubjects: left };
  }, [activeDoc]);

  const registerCardRef = useCallback(
    (subjectId: string, el: HTMLDivElement | null) => {
      if (el) cardRefsMap.current[subjectId] = el;
      else delete cardRefsMap.current[subjectId];
    },
    []
  );

  // Compute SVG bezier / hierarchical connectors between Hub and every Subject Card (zoom-safe)
  const recomputeConnectors = useCallback(() => {
    const canvas = canvasRef.current;
    const hub = centerHubRef.current;
    if (
      !canvas ||
      !hub ||
      !activeDoc ||
      activeDoc.shape === 'timeline_roadmap' ||
      activeDoc.shape === 'kanban_board' ||
      activeDoc.shape === 'cornell_grid' ||
      activeDoc.shape === 'bullet_outline'
    ) {
      setConnectors([]);
      return;
    }

    const canvasRect = canvas.getBoundingClientRect();
    const hubRect = hub.getBoundingClientRect();
    if (canvasRect.width === 0 || hubRect.width === 0) return;

    const scale = zoom || 1;
    const hubLeft = (hubRect.left - canvasRect.left) / scale;
    const hubRight = (hubRect.right - canvasRect.left) / scale;
    const hubTop = (hubRect.top - canvasRect.top) / scale;
    const hubBottom = (hubRect.bottom - canvasRect.top) / scale;
    const hubCenterX = hubLeft + hubRect.width / (2 * scale);
    const hubCenterY = hubTop + hubRect.height / (2 * scale);

    const nextConnectors: SvgConnectorPath[] = [];

    activeDoc.subjects.forEach((subj) => {
      const cardEl = cardRefsMap.current[subj.id];
      if (!cardEl) return;
      const cardRect = cardEl.getBoundingClientRect();
      if (cardRect.width === 0) return;

      const cardLeft = (cardRect.left - canvasRect.left) / scale;
      const cardRight = (cardRect.right - canvasRect.left) / scale;
      const cardTop = (cardRect.top - canvasRect.top) / scale;
      const cardBottom = (cardRect.bottom - canvasRect.top) / scale;
      const cardCenterX = cardLeft + cardRect.width / (2 * scale);
      const cardCenterY = cardTop + cardRect.height / (2 * scale);

      let startX = hubCenterX;
      let startY = hubCenterY;
      let endX = cardCenterX;
      let endY = cardCenterY;

      if (activeDoc.shape === 'hierarchical_org') {
        startX = hubCenterX;
        startY = hubBottom;
        endX = cardCenterX;
        endY = cardTop;
      } else {
        const isCardRightOfHub = cardCenterX > hubCenterX + 30;
        const isCardLeftOfHub = cardCenterX < hubCenterX - 30;

        if (isCardRightOfHub) {
          startX = hubRight - 6;
          endX = cardLeft + 2;
        } else if (isCardLeftOfHub) {
          startX = hubLeft + 6;
          endX = cardRight - 2;
        } else {
          startX = hubCenterX;
          endX = cardCenterX;
          if (cardCenterY < hubCenterY) {
            startY = hubTop;
            endY = cardBottom;
          } else {
            startY = hubBottom;
            endY = cardTop;
          }
        }
      }

      const isHorizontalBranch =
        activeDoc.shape !== 'hierarchical_org' &&
        Math.abs(cardCenterX - hubCenterX) > 30;

      const dx = (endX - startX) * 0.55;
      const dy = (endY - startY) * 0.15;

      const d = isHorizontalBranch
        ? `M ${startX} ${startY} C ${startX + dx} ${startY + dy}, ${
            endX - dx
          } ${endY - dy}, ${endX} ${endY}`
        : `M ${startX} ${startY} C ${startX} ${
            (startY + endY) / 2
          }, ${endX} ${(startY + endY) / 2}, ${endX} ${endY}`;

      const sketchD = isHorizontalBranch
        ? `M ${startX} ${startY + 4} C ${startX + dx} ${startY + dy + 6}, ${
            endX - dx
          } ${endY - dy - 4}, ${endX} ${endY + 3}`
        : `M ${startX + 3} ${startY} C ${startX + 5} ${
            (startY + endY) / 2
          }, ${endX - 3} ${(startY + endY) / 2}, ${endX + 2} ${endY}`;

      const straightD = `M ${startX} ${startY} L ${
        (startX + endX) / 2
      } ${startY} L ${(startX + endX) / 2} ${endY} L ${endX} ${endY}`;

      const midRailY = hubBottom + 28;
      const hierarchicalD = `M ${startX} ${startY} L ${startX} ${midRailY} L ${endX} ${midRailY} L ${endX} ${endY}`;

      const palette = getPaletteById(subj.colorId);
      nextConnectors.push({
        id: subj.id,
        d,
        sketchD,
        straightD,
        hierarchicalD,
        color: isBwMode ? '#0f172a' : palette.hex,
        dotX: endX,
        dotY: endY,
      });
    });

    setConnectors(nextConnectors);
  }, [activeDoc, zoom, isBwMode]);

  useLayoutEffect(() => {
    recomputeConnectors();
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ro = new ResizeObserver(() => {
      requestAnimationFrame(recomputeConnectors);
    });
    ro.observe(canvas);
    window.addEventListener('resize', recomputeConnectors);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', recomputeConnectors);
    };
  }, [
    recomputeConnectors,
    activeDoc?.subjects,
    activeDoc?.shape,
    activeDoc?.fontId,
    activeDoc?.printColorMode,
    zoom,
  ]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = workspaceWrapperRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showToast('تعذر تفعيل وضع ملء الشاشة في هذا المتصفح');
    }
  };

  // Subject CRUD
  const openAddSubjectModal = () => {
    setEditingSubject(null);
    setSubjNameInput('');
    setSubjEmojiInput('📘');
    setSubjColorInput(
      SUBJECT_PALETTES[(activeDoc?.subjects.length || 0) % SUBJECT_PALETTES.length].id
    );
    setIsSubjectModalOpen(true);
  };

  const openEditSubjectModal = (subj: MindMapSubjectNode) => {
    setEditingSubject(subj);
    setSubjNameInput(subj.name);
    setSubjEmojiInput(subj.emoji);
    setSubjColorInput(subj.colorId);
    setIsSubjectModalOpen(true);
  };

  const handleSaveSubjectModal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = subjNameInput.trim();
    if (!trimmed) return;

    if (editingSubject) {
      updateActiveDoc((doc) => ({
        ...doc,
        subjects: doc.subjects.map((s) =>
          s.id === editingSubject.id
            ? {
                ...s,
                name: trimmed,
                emoji: subjEmojiInput,
                colorId: subjColorInput,
              }
            : s
        ),
      }));
      showToast('تم تحديث المادة بنجاح');
    } else {
      const newNode: MindMapSubjectNode = {
        id: createSafeId('subj'),
        name: trimmed,
        emoji: subjEmojiInput,
        colorId: subjColorInput,
        items: [],
      };
      updateActiveDoc((doc) => ({
        ...doc,
        subjects: [...doc.subjects, newNode],
      }));
      showToast('تمت إضافة المادة للخريطة — اكتب فروعها وفروعها الفرعية الآن');
    }
    setIsSubjectModalOpen(false);
  };

  const parseQuickSubjectsText = (raw: string): MindMapSubjectNode[] => {
    const names = raw
      .split(/[\n،,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return names.map((name, idx) => ({
      id: createSafeId('subj'),
      name,
      emoji: guessEmojiForSubjectName(name),
      colorId: SUBJECT_PALETTES[idx % SUBJECT_PALETTES.length].id,
      items: [],
    }));
  };

  const handleQuickAddSubjectsFromEmpty = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseQuickSubjectsText(quickSubjectsLine);
    if (parsed.length === 0) return;
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: [...doc.subjects, ...parsed],
    }));
    setQuickSubjectsLine('');
    showToast(`تمت إضافة ${parsed.length} مادة بنجاح — أضف الفروع أسفل كل مادة الآن`);
  };

  // Add Track Subjects (EMPTY items — student fills them from zero!)
  const handleAddTrackSubjects = (trackId: string, replaceExisting: boolean) => {
    const track = ACADEMIC_TRACKS.find((t) => t.id === trackId);
    if (!track || !activeDoc) return;

    const existingNames = new Set(
      activeDoc.subjects.map((s) => s.name.trim())
    );
    const freshNodes: MindMapSubjectNode[] = track.subjects
      .filter((t) => replaceExisting || !existingNames.has(t.name.trim()))
      .map((t) => ({
        id: createSafeId('subj'),
        name: t.name,
        emoji: t.emoji,
        colorId: t.colorId,
        items: [],
      }));

    updateActiveDoc((doc) => ({
      ...doc,
      trackId,
      subjects: replaceExisting ? freshNodes : [...doc.subjects, ...freshNodes],
    }));
    setActiveStudioPanel('none');
    showToast(`تم تجهيز مواد (${track.label}) فارغة لتخطيطها من الصفر`);
  };

  const handleAddSingleCatalogSubject = (
    name: string,
    emoji: string,
    colorId: string
  ) => {
    if (!activeDoc) return;
    if (activeDoc.subjects.some((s) => s.name.trim() === name.trim())) {
      showToast(`مادة "${name}" موجودة بالفعل في خريطتك`);
      return;
    }
    const newNode: MindMapSubjectNode = {
      id: createSafeId('subj'),
      name,
      emoji,
      colorId,
      items: [],
    };
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: [...doc.subjects, newNode],
    }));
    showToast(`تمت إضافة ${emoji} ${name} إلى الخريطة`);
  };

  // Apply Starter Template (either create new map or populate active map)
  const handleLaunchTemplateAsNewMap = (template: MindMapStarterTemplate) => {
    const created = buildDocumentFromTemplate(
      template,
      studentDefaultName,
      newMapTitleInput.trim() || template.title
    );
    const next = [...documents, created];
    saveDocuments(next);
    setActiveDocId(created.id);
    setNewMapTitleInput('');
    setNewMapSubjectsInput('');
    setIsNewMapModalOpen(false);
    setActiveStudioPanel('none');
    showToast(`تم إنشاء خريطة "${created.title}" جاهزة للتخصيص`);
  };

  const handleApplyTemplateToActiveMap = (template: MindMapStarterTemplate) => {
    if (!activeDoc) return;
    const built = buildDocumentFromTemplate(template, activeDoc.studentName);
    updateActiveDoc((doc) => ({
      ...doc,
      shape: template.defaultShape,
      scope: template.defaultScope,
      paper: template.defaultPaper,
      motto: template.defaultMotto,
      subjects:
        template.subjects.length === 0
          ? []
          : [...doc.subjects, ...built.subjects],
    }));
    setActiveStudioPanel('none');
    showToast(
      template.subjects.length === 0
        ? 'تم تفريغ الخريطة لتبدأها من الصفر'
        : `تمت إضافة هيكل "${template.title}" لخريطتك`
    );
  };

  // Branch Items CRUD
  const handleAddBranchItem = (subjectId: string, text: string) => {
    const newItem: MindMapBranchItem = {
      id: createSafeId('item'),
      text,
      completed: false,
      subItems: [],
    };
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) =>
        s.id === subjectId ? { ...s, items: [...s.items, newItem] } : s
      ),
    }));
  };

  const handleToggleBranchItem = (subjectId: string, itemId: string) => {
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              items: s.items.map((it) =>
                it.id === itemId ? { ...it, completed: !it.completed } : it
              ),
            }
          : s
      ),
    }));
  };

  const handleDeleteBranchItem = (subjectId: string, itemId: string) => {
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) =>
        s.id === subjectId
          ? { ...s, items: s.items.filter((it) => it.id !== itemId) }
          : s
      ),
    }));
  };

  const handleMoveBranchItem = (
    subjectId: string,
    itemId: string,
    direction: 'up' | 'down'
  ) => {
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) => {
        if (s.id !== subjectId) return s;
        const idx = s.items.findIndex((i) => i.id === itemId);
        if (idx === -1) return s;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= s.items.length) return s;
        const nextItems = [...s.items];
        const [moved] = nextItems.splice(idx, 1);
        nextItems.splice(targetIdx, 0, moved);
        return { ...s, items: nextItems };
      }),
    }));
  };

  // Sub-Branch Items CRUD
  const handleAddSubBranchItem = (
    subjectId: string,
    itemId: string,
    text: string
  ) => {
    const newSub = { id: createSafeId('sub'), text, completed: false };
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              items: s.items.map((it) =>
                it.id === itemId
                  ? { ...it, subItems: [...(it.subItems || []), newSub] }
                  : it
              ),
            }
          : s
      ),
    }));
  };

  const handleToggleSubBranchItem = (
    subjectId: string,
    itemId: string,
    subItemId: string
  ) => {
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              items: s.items.map((it) =>
                it.id === itemId
                  ? {
                      ...it,
                      subItems: (it.subItems || []).map((sub) =>
                        sub.id === subItemId
                          ? { ...sub, completed: !sub.completed }
                          : sub
                      ),
                    }
                  : it
              ),
            }
          : s
      ),
    }));
  };

  const handleEditSubBranchItem = (
    subjectId: string,
    itemId: string,
    subItemId: string,
    text: string
  ) => {
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              items: s.items.map((it) =>
                it.id === itemId
                  ? {
                      ...it,
                      subItems: (it.subItems || []).map((sub) =>
                        sub.id === subItemId ? { ...sub, text } : sub
                      ),
                    }
                  : it
              ),
            }
          : s
      ),
    }));
  };

  const handleDeleteSubBranchItem = (
    subjectId: string,
    itemId: string,
    subItemId: string
  ) => {
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) =>
        s.id === subjectId
          ? {
              ...s,
              items: s.items.map((it) =>
                it.id === itemId
                  ? {
                      ...it,
                      subItems: (it.subItems || []).filter(
                        (sub) => sub.id !== subItemId
                      ),
                    }
                  : it
              ),
            }
          : s
      ),
    }));
  };

  const handleSaveBranchItemStyle = (updatedItem: MindMapBranchItem) => {
    if (!stylerTarget) return;
    updateActiveDoc((doc) => ({
      ...doc,
      subjects: doc.subjects.map((s) =>
        s.id === stylerTarget.subjectId
          ? {
              ...s,
              items: s.items.map((it) =>
                it.id === updatedItem.id ? updatedItem : it
              ),
            }
          : s
      ),
    }));
    setStylerTarget(null);
    showToast('تم حفظ تنسيق البند والفروع الفرعية بنجاح');
  };

  const handleMoveSubject = (subjectId: string, direction: 'up' | 'down') => {
    if (!activeDoc) return;
    const idx = activeDoc.subjects.findIndex((s) => s.id === subjectId);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= activeDoc.subjects.length) return;
    const nextSubjects = [...activeDoc.subjects];
    const [moved] = nextSubjects.splice(idx, 1);
    nextSubjects.splice(targetIdx, 0, moved);
    updateActiveDoc((doc) => ({ ...doc, subjects: nextSubjects }));
  };

  const handleSendItemToSchedule = (
    subject: MindMapSubjectNode,
    item: MindMapBranchItem,
    dayIndex: number
  ) => {
    const schedKey = `mr_radwan_student_schedule_${userId}`;
    const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    try {
      const existingRaw = localStorage.getItem(schedKey);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      const list = Array.isArray(existing) ? existing : [];
      const newTask = {
        id: createSafeId('task'),
        title: `${subject.emoji} ${subject.name}: ${item.text}`,
        time: '16:00',
        duration: 45,
        completed: item.completed,
        day: dayIndex,
        subject: subject.name,
        category: 'study',
        priority: item.priority === 'high' ? 'high' : 'normal',
        notes: `مضاف من الخريطة الذهنية: ${activeDoc?.title || ''}`,
      };
      localStorage.setItem(schedKey, JSON.stringify([...list, newTask]));

      updateActiveDoc((doc) => ({
        ...doc,
        subjects: doc.subjects.map((s) =>
          s.id === subject.id
            ? {
                ...s,
                items: s.items.map((it) =>
                  it.id === item.id ? { ...it, scheduledDay: dayIndex } : it
                ),
              }
            : s
        ),
      }));
      showToast(`تمت إضافة "${item.text}" إلى جدول يوم ${dayNames[dayIndex]}`);
    } catch {
      showToast('تعذر إضافة البند إلى جدول المذاكرة');
    }
  };

  const handleDownloadPng = async (mode: MindMapPrintColorMode) => {
    if (!activeDoc || isExportingImage) return;
    setIsExportMenuOpen(false);
    setIsExportingImage(true);
    try {
      const ok = await downloadMindMapImage(activeDoc, mode);
      if (ok) {
        showToast(
          mode === 'bw'
            ? 'تم تنزيل الخريطة كصورة PNG (أبيض وأسود للطباعة)'
            : 'تم تنزيل الخريطة كصورة PNG بالألوان الكاملة'
        );
      } else {
        showToast('تعذر إنشاء ملف الصورة، حاول مرة أخرى');
      }
    } finally {
      setIsExportingImage(false);
    }
  };

  const handlePrintWithMode = (mode: MindMapPrintColorMode) => {
    if (!activeDoc) return;
    if (printColorMode !== mode) {
      updateActiveDoc((d) => ({ ...d, printColorMode: mode }));
    }
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const handleExportActiveMapJson = () => {
    if (!activeDoc) return;
    setIsExportMenuOpen(false);
    try {
      const blob = new Blob([JSON.stringify(activeDoc, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeDoc.title.replace(/\s+/g, '_') || 'mindmap'}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('تم تنزيل نسخة احتياطية من الخريطة بصيغة JSON');
    } catch {
      showToast('تعذر تصدير الخريطة');
    }
  };

  const handleImportMapJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setIsExportMenuOpen(false);
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !parsed.title || !Array.isArray(parsed.subjects)) {
        showToast('ملف الخريطة غير صالح');
        return;
      }
      const importedDoc: MindMapDocument = {
        ...createBlankDocument(studentDefaultName, `${parsed.title}`),
        ...parsed,
        id: createSafeId('mm'),
        updatedAt: new Date().toISOString(),
      };
      const next = [...documents, importedDoc];
      saveDocuments(next);
      setActiveDocId(importedDoc.id);
      showToast('تم استيراد الخريطة بنجاح');
    } catch {
      showToast('تعذر قراءة ملف الخريطة');
    }
  };

  // Multi-map Management
  const handleCreateNewScratchMap = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newMapTitleInput.trim() || `خريطة مذاكرة ${documents.length + 1}`;
    const newSubjects = parseQuickSubjectsText(newMapSubjectsInput);
    const newDoc: MindMapDocument = {
      ...createBlankDocument(studentDefaultName, title),
      scope: newMapScope,
      shape: newMapShape,
      subjects: newSubjects,
    };
    const next = [...documents, newDoc];
    saveDocuments(next);
    setActiveDocId(newDoc.id);
    setNewMapTitleInput('');
    setNewMapSubjectsInput('');
    setIsNewMapModalOpen(false);
    showToast(
      newSubjects.length > 0
        ? `تم إنشاء "${title}" وبداخلها ${newSubjects.length} مواد جاهزة للتفريع`
        : 'تم إنشاء خريطة جديدة فارغة من الصفر'
    );
  };

  const handleCreateTrackMap = (trackId: string) => {
    const track = ACADEMIC_TRACKS.find((t) => t.id === trackId);
    if (!track) return;
    const title = newMapTitleInput.trim() || track.label;
    const newDoc: MindMapDocument = {
      ...createBlankDocument(studentDefaultName, title),
      trackId,
      scope: newMapScope,
      shape: newMapShape,
      subjects: track.subjects.map((t) => ({
        id: createSafeId('subj'),
        name: t.name,
        emoji: t.emoji,
        colorId: t.colorId,
        items: [],
      })),
    };
    const next = [...documents, newDoc];
    saveDocuments(next);
    setActiveDocId(newDoc.id);
    setNewMapTitleInput('');
    setIsNewMapModalOpen(false);
    showToast(`تم إنشاء خريطة "${title}" بمواد الشعبة`);
  };

  const handleDuplicateActiveMap = () => {
    if (!activeDoc) return;
    const clone: MindMapDocument = {
      ...activeDoc,
      id: createSafeId('mm'),
      title: `${activeDoc.title} (نسخة)`,
      updatedAt: new Date().toISOString(),
    };
    const next = [...documents, clone];
    saveDocuments(next);
    setActiveDocId(clone.id);
    showToast('تم إنشاء نسخة من الخريطة الحالية');
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.type === 'subject') {
      updateActiveDoc((doc) => ({
        ...doc,
        subjects: doc.subjects.filter((s) => s.id !== deleteTarget.subject.id),
      }));
      showToast(`تم حذف مادة ${deleteTarget.subject.name} من الخريطة`);
    } else if (deleteTarget.type === 'map') {
      const remaining = documents.filter((d) => d.id !== deleteTarget.doc.id);
      if (remaining.length === 0) {
        const fresh = createBlankDocument(studentDefaultName);
        saveDocuments([fresh]);
        setActiveDocId(fresh.id);
      } else {
        saveDocuments(remaining);
        if (activeDocId === deleteTarget.doc.id) {
          setActiveDocId(remaining[0].id);
        }
      }
      showToast('تم حذف الخريطة بنجاح');
    }
    setDeleteTarget(null);
  };

  if (!isLoaded || !activeDoc) {
    return (
      <div className="p-12 flex justify-center items-center">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const activeFont =
    MIND_MAP_FONTS.find((f) => f.id === activeDoc.fontId) || MIND_MAP_FONTS[0];
  const activeShapeInfo =
    MIND_MAP_SHAPE_ITEMS.find((s) => s.id === activeDoc.shape) ||
    MIND_MAP_SHAPE_ITEMS[0];
  const totalBranches = activeDoc.subjects.reduce(
    (sum, s) => sum + s.items.length,
    0
  );
  const completedBranches = activeDoc.subjects.reduce(
    (sum, s) => sum + s.items.filter((i) => i.completed).length,
    0
  );
  const totalSubBranches = activeDoc.subjects.reduce(
    (sum, s) =>
      sum + s.items.reduce((acc, it) => acc + (it.subItems?.length || 0), 0),
    0
  );

  const renderSubjectCard = (subj: MindMapSubjectNode, globalIdx: number) => (
    <SubjectNodeCard
      key={subj.id}
      subject={subj}
      shape={activeDoc.shape}
      stepIndex={globalIdx}
      showCheckboxesInPrint={activeDoc.showCheckboxesInPrint}
      printColorMode={printColorMode}
      canMoveUp={globalIdx > 0}
      canMoveDown={globalIdx < activeDoc.subjects.length - 1}
      onMoveSubject={handleMoveSubject}
      onAddBranchItem={handleAddBranchItem}
      onToggleBranchItem={handleToggleBranchItem}
      onDeleteBranchItem={handleDeleteBranchItem}
      onMoveBranchItem={handleMoveBranchItem}
      onAddSubBranchItem={handleAddSubBranchItem}
      onToggleSubBranchItem={handleToggleSubBranchItem}
      onEditSubBranchItem={handleEditSubBranchItem}
      onDeleteSubBranchItem={handleDeleteSubBranchItem}
      onSendItemToSchedule={handleSendItemToSchedule}
      onOpenItemStyler={(subjectId, item) =>
        setStylerTarget({
          subjectId,
          subjectName: subj.name,
          item,
        })
      }
      onEditSubject={openEditSubjectModal}
      onDeleteSubject={(s) => setDeleteTarget({ type: 'subject', subject: s })}
      registerCardRef={registerCardRef}
    />
  );

  return (
    <div
      ref={workspaceWrapperRef}
      className={`space-y-5 ${
        isFullscreen
          ? 'p-4 md:p-6 bg-slate-50 dark:bg-slate-950 overflow-y-auto h-screen'
          : ''
      }`}
      dir="rtl"
    >
      {/* Toast Feedback */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="no-print fixed bottom-6 left-6 z-50 px-4 py-3 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black shadow-xl flex items-center gap-2"
          >
            <Check className="w-4 h-4 text-emerald-500" />
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. Multi-Map Switcher & Action Bar */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          {/* Map Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {documents.map((doc) => {
              const isSelected = doc.id === activeDoc.id;
              return (
                <div
                  key={doc.id}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-black shrink-0 transition-colors ${
                    isSelected
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-500'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveDocId(doc.id)}
                    className="whitespace-nowrap"
                  >
                    {doc.title}
                  </button>
                  {documents.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ type: 'map', doc })}
                      title="حذف هذه الخريطة"
                      className={`p-0.5 rounded-md ${
                        isSelected
                          ? 'hover:bg-white/20 text-white'
                          : 'text-slate-400 hover:text-rose-500'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setNewMapTab('scratch');
                setIsNewMapModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 text-slate-600 dark:text-slate-300 text-xs font-black flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>خريطة جديدة</span>
            </button>
          </div>

          {/* Primary Actions Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddSubjectModal}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مادة بنفسك</span>
            </button>

            <button
              type="button"
              onClick={() => setIsShapesGalleryOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-black flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Shapes className="w-4 h-4 text-emerald-500" />
              <span>أشكال الخرائط ({MIND_MAP_SHAPE_ITEMS.length})</span>
            </button>

            {/* Color vs Black & White Print Preview Mode Switch */}
            <div
              className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
              role="group"
              aria-label="وضع الألوان والطباعة"
            >
              <button
                type="button"
                onClick={() =>
                  updateActiveDoc((d) => ({ ...d, printColorMode: 'color' }))
                }
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors whitespace-nowrap ${
                  !isBwMode
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>ألوان</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateActiveDoc((d) => ({ ...d, printColorMode: 'bw' }))
                }
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 transition-colors whitespace-nowrap ${
                  isBwMode
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Contrast className="w-3.5 h-3.5" />
                <span>أبيض وأسود</span>
              </button>
            </div>

            {/* Download Image & JSON Menu */}
            <div ref={exportMenuRef} className="relative shrink-0">
              <button
                type="button"
                disabled={isExportingImage}
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-black flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ImageIcon className="w-4 h-4" />
                <span>{isExportingImage ? 'جاري التجهيز...' : 'تنزيل كصورة'}</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {isExportMenuOpen && (
                <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-2 z-50 space-y-1">
                  <button
                    type="button"
                    onClick={() => handleDownloadPng('color')}
                    className="w-full text-right px-3 py-2.5 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-black text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-emerald-600" />
                      <span>تنزيل صورة PNG (ألوان)</span>
                    </span>
                    <Download className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPng('bw')}
                    className="w-full text-right px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-black text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <Contrast className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                      <span>تنزيل صورة PNG (أبيض وأسود)</span>
                    </span>
                    <Download className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                  <div className="border-t border-slate-100 dark:border-slate-800 my-1" />
                  <button
                    type="button"
                    onClick={handleExportActiveMapJson}
                    className="w-full text-right px-3 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2"
                  >
                    <span>تصدير نسخة احتياطية (JSON)</span>
                    <Download className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => importFileRef.current?.click()}
                    className="w-full text-right px-3 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2"
                  >
                    <span>استيراد خريطة من ملف (JSON)</span>
                    <Upload className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                </div>
              )}
              <input
                ref={importFileRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportMapJson}
                className="hidden"
              />
            </div>

            {/* Print Actions (Active Mode + Quick B&W / Color) */}
            <button
              type="button"
              onClick={() => handlePrintWithMode(printColorMode)}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-black flex items-center gap-1.5 transition-opacity whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة ({isBwMode ? 'أبيض وأسود' : 'ألوان'})</span>
            </button>

            {/* Zoom Controls */}
            <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.1).toFixed(2)))}
                title="تصغير العرض"
                className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title="إعادة ضبط التكبير"
                className="px-2 text-[11px] font-black text-slate-700 dark:text-slate-200 tabular-nums"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.2, +(z + 0.1).toFixed(2)))}
                title="تكبير العرض"
                className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleDuplicateActiveMap}
              title="نسخ الخريطة الحالية"
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors shrink-0"
            >
              <Copy className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'إنهاء ملء الشاشة' : 'عرض بملء الشاشة'}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Studio Expandable Customization Tabs */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setActiveStudioPanel((p) => (p === 'templates' ? 'none' : 'templates'))
              }
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                activeStudioPanel === 'templates'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>القوالب الجاهزة ({MIND_MAP_STARTER_TEMPLATES.length})</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setActiveStudioPanel((p) => (p === 'tracks' ? 'none' : 'tracks'))
              }
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                activeStudioPanel === 'tracks'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>الشعب والمواد بالإيموجي</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setActiveStudioPanel((p) => (p === 'fonts' ? 'none' : 'fonts'))
              }
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                activeStudioPanel === 'fonts'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>الخطوط (يدوي / رسمي)</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setActiveStudioPanel((p) => (p === 'paper' ? 'none' : 'paper'))
              }
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                activeStudioPanel === 'paper'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>الورقة والمدى والطباعة</span>
            </button>
          </div>

          <div className="text-xs font-bold text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2.5 tabular-nums">
            <span>الشكل: {activeShapeInfo.title}</span>
            <span aria-hidden="true">·</span>
            <span>{activeDoc.subjects.length} مواد</span>
            <span aria-hidden="true">·</span>
            <span>
              {completedBranches}/{totalBranches} بند
              {totalSubBranches > 0 ? ` (${totalSubBranches} فرعي)` : ''}
            </span>
          </div>
        </div>

        {/* Panel 0: Curated Templates Gallery */}
        {activeStudioPanel === 'templates' && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  قوالب خرائط ذهنية متطورة وجاهزة للتعديل
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  اختر أي قالب لإنشاء خريطة جديدة به فوراً أو أضف هيكله إلى خريطتك الحالية ثم عدّل الفروع والفروع الفرعية
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {MIND_MAP_STARTER_TEMPLATES.map((tpl) => (
                <div
                  key={tpl.id}
                  className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {TEMPLATE_CATEGORY_LABELS[tpl.category]}
                      </span>
                      <span className="tabular-nums">
                        {tpl.subjects.length === 0
                          ? 'فارغة 100%'
                          : `${tpl.subjects.length} محاور`}
                      </span>
                    </div>
                    <h5 className="text-sm font-black text-slate-900 dark:text-white">
                      {tpl.title}
                    </h5>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {tpl.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleLaunchTemplateAsNewMap(tpl)}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black transition-colors whitespace-nowrap"
                    >
                      إنشاء كخريطة جديدة
                    </button>
                    {tpl.subjects.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleApplyTemplateToActiveMap(tpl)}
                        className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black transition-colors whitespace-nowrap"
                      >
                        دمج بالحالية
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Panel 1: Academic Tracks & Emoji Subject Catalog (No preset lessons!) */}
        {activeStudioPanel === 'tracks' && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  اختر شعبتك أو مسارك الدراسي لإضافة المواد برموزها المميزة
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  تضاف المواد فارغة تماماً بدون أي دروس جاهزة لتبدأ أنت التخطيط بطريقتك
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {ACADEMIC_TRACKS.map((tr) => {
                const isCurrent = activeDoc.trackId === tr.id;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() =>
                      updateActiveDoc((d) => ({ ...d, trackId: tr.id }))
                    }
                    className={`px-3.5 py-2 rounded-xl text-xs font-black border flex items-center gap-1.5 transition-colors ${
                      isCurrent
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span>{tr.badgeEmoji}</span>
                    <span>{tr.label}</span>
                  </button>
                );
              })}
            </div>

            {(() => {
              const chosenTrack =
                ACADEMIC_TRACKS.find((t) => t.id === activeDoc.trackId) ||
                ACADEMIC_TRACKS[0];
              return (
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      مواد {chosenTrack.label} — اضغط على مادة لإضافتها منفردة أو أضفها كلها:
                    </span>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleAddTrackSubjects(chosenTrack.id, false)
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                      >
                        + إضافة مواد الشعبة الناقصة
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleAddTrackSubjects(chosenTrack.id, true)
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black"
                      >
                        تجهيز خريطة الشعبة بالكامل
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {chosenTrack.subjects.map((sub) => {
                      const pal = getPaletteById(sub.colorId);
                      const alreadyAdded = activeDoc.subjects.some(
                        (s) => s.name.trim() === sub.name.trim()
                      );
                      return (
                        <button
                          key={sub.name}
                          type="button"
                          onClick={() =>
                            handleAddSingleCatalogSubject(
                              sub.name,
                              sub.emoji,
                              sub.colorId
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all ${
                            alreadyAdded
                              ? 'opacity-60 border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                              : `${pal.borderClass} bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:scale-[1.02]`
                          }`}
                        >
                          <span>{sub.emoji}</span>
                          <span>{sub.name}</span>
                          {alreadyAdded ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Plus className="w-3 h-3 text-slate-400" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Panel 2: Handwritten & Formal Fonts (Arabic + English) */}
        {activeStudioPanel === 'fonts' && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-slate-900 dark:text-white">
                خطوط الكتابة اليدوية وخطوط الكمبيوتر الرسمية (عربي + English)
              </h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {MIND_MAP_FONTS.map((f) => {
                const selected = activeDoc.fontId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      updateActiveDoc((d) => ({ ...d, fontId: f.id }))
                    }
                    className={`text-right p-3 rounded-xl border transition-all ${
                      selected
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        {f.label}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500">
                        {f.category === 'handwritten' ? 'خط يدوي' : 'رسمي'}
                      </span>
                    </div>
                    <div
                      className="text-sm text-slate-700 dark:text-slate-200 flex items-center justify-between"
                      style={{ fontFamily: f.cssStack }}
                    >
                      <span>{f.sampleAr}</span>
                      <span dir="ltr">{f.sampleEn}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Panel 3: Paper Texture, Scope, Print Checkboxes, Color/BW Print, Student Name */}
        {activeStudioPanel === 'paper' && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Student Name & Scope */}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-black text-slate-700 dark:text-slate-300 block mb-1">
                  اسم الطالب على الورقة والصورة
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={activeDoc.studentName}
                    onChange={(e) =>
                      updateActiveDoc((d) => ({
                        ...d,
                        studentName: e.target.value,
                      }))
                    }
                    className="w-full pr-9 pl-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-slate-700 dark:text-slate-300 block mb-1">
                  نطاق الخطة الزمني
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['daily', 'weekly', 'monthly'] as MindMapScope[]).map(
                    (sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() =>
                          updateActiveDoc((d) => ({ ...d, scope: sc }))
                        }
                        className={`py-2 rounded-xl text-xs font-black border transition-colors ${
                          activeDoc.scope === sc
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {SCOPE_LABELS[sc]}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Paper Texture */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-700 dark:text-slate-300 block">
                خلفية ورقة الرسم والطباعة
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {PAPER_LABELS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      updateActiveDoc((d) => ({ ...d, paper: p.id }))
                    }
                    className={`py-2 px-3 rounded-xl text-xs font-bold border text-right transition-colors ${
                      activeDoc.paper === p.id
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Print Options & Motto */}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-black text-slate-700 dark:text-slate-300 block mb-1">
                  عبارة تحفيزية / خلاصة أسفل الخريطة
                </label>
                <input
                  type="text"
                  value={activeDoc.motto}
                  onChange={(e) =>
                    updateActiveDoc((d) => ({ ...d, motto: e.target.value }))
                  }
                  placeholder="اكتب عبارتك التحفيزية..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  updateActiveDoc((d) => ({
                    ...d,
                    showCheckboxesInPrint: !d.showCheckboxesInPrint,
                  }))
                }
                className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between"
              >
                <span>إظهار مربعات الإنجاز عند الطباعة والصورة</span>
                {activeDoc.showCheckboxesInPrint ? (
                  <CheckSquare className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handlePrintWithMode('color')}
                  className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center justify-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة ألوان</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintWithMode('bw')}
                  className="py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black flex items-center justify-center gap-1"
                >
                  <Contrast className="w-3.5 h-3.5" />
                  <span>طباعة أبيض وأسود</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. THE PRINTABLE MIND MAP CANVAS */}
      <div
        id="student-mind-map-printable"
        style={{ '--mm-font': activeFont.cssStack } as React.CSSProperties}
        className={`mindmap-custom-font mm-paper-${activeDoc.paper} ${
          isBwMode ? 'mm-bw-mode' : 'mm-color-mode'
        } rounded-[2rem] border border-slate-200 dark:border-slate-800 p-5 sm:p-8 shadow-sm relative overflow-hidden`}
      >
        {/* Decorative Sketchbook Corner Pen Doodles (Visible in Sketchbook Color Mode) */}
        {activeDoc.shape === 'sketchbook' && !isBwMode && (
          <svg
            aria-hidden="true"
            viewBox="0 0 120 120"
            className="w-20 h-20 absolute top-3 left-3 text-amber-500/35 dark:text-amber-400/25 pointer-events-none"
          >
            <path
              d="M15 45 C 25 15, 55 12, 65 30 C 75 48, 35 62, 22 48"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="4 4"
            />
            <path
              d="M78 18 L 84 26 L 94 22 L 88 31 L 96 38 L 86 38 L 81 47 L 79 37 L 69 35 L 78 29 Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          </svg>
        )}

        {/* Sheet Top Bar: Student Identity + Scope */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-5 mb-6 border-b border-dashed border-slate-300 dark:border-slate-700">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-base shrink-0 ${
                isBwMode
                  ? 'bg-slate-900 text-white border border-slate-900'
                  : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
              }`}
            >
              {activeDoc.studentName.charAt(0) || 'ط'}
            </div>
            <div>
              <div
                className={`text-xs font-bold ${
                  isBwMode ? 'text-slate-700' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                خريطة الطالب / الطالبة
              </div>
              <input
                type="text"
                value={activeDoc.studentName}
                onChange={(e) =>
                  updateActiveDoc((d) => ({ ...d, studentName: e.target.value }))
                }
                aria-label="اسم الطالب"
                className={`text-base font-black bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none px-0.5 ${
                  isBwMode ? 'text-slate-900' : 'text-slate-900 dark:text-white'
                }`}
              />
            </div>
          </div>

          <div
            className={`flex items-center gap-3 text-xs font-bold ${
              isBwMode ? 'text-slate-800' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <span className="flex items-center gap-1">
              <Calendar
                className={`w-3.5 h-3.5 ${
                  isBwMode ? 'text-slate-900' : 'text-emerald-500'
                }`}
              />
              {SCOPE_LABELS[activeDoc.scope]}
            </span>
            <span aria-hidden="true">·</span>
            <span>Easy English مع مستر محمد رضوان</span>
          </div>
        </div>

        {/* Dynamic Canvas Layouts for All 10 Shapes */}
        <div className="overflow-x-auto">
          <div
            ref={canvasRef}
            style={{
              transform: zoom !== 1 ? `scale(${zoom})` : undefined,
              transformOrigin: 'top center',
            }}
            className="relative z-10 min-h-[420px] transition-transform duration-200"
          >
            {/* Dynamic Bezier & Hierarchical Tree SVG Overlay */}
            <svg
              aria-hidden="true"
              className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none z-0"
            >
              {activeDoc.shape === 'radial_orbit' &&
                activeDoc.subjects.length > 0 && (
                  <g opacity={isBwMode ? 0.35 : 0.25}>
                    <circle
                      cx="50%"
                      cy="50%"
                      r="190"
                      fill="none"
                      stroke={isBwMode ? '#0f172a' : '#10b981'}
                      strokeWidth="1.6"
                      strokeDasharray="6 6"
                    />
                    <circle
                      cx="50%"
                      cy="50%"
                      r="290"
                      fill="none"
                      stroke={isBwMode ? '#334155' : '#0284c7'}
                      strokeWidth="1.4"
                      strokeDasharray="4 6"
                    />
                  </g>
                )}

              {connectors.map((c) => {
                if (activeDoc.shape === 'hierarchical_org') {
                  return (
                    <g key={c.id}>
                      <path
                        d={c.hierarchicalD}
                        fill="none"
                        stroke={c.color}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle cx={c.dotX} cy={c.dotY} r="4.5" fill={c.color} />
                    </g>
                  );
                }
                if (activeDoc.shape === 'formal_sheet') {
                  return (
                    <g key={c.id}>
                      <path
                        d={c.straightD}
                        fill="none"
                        stroke={c.color}
                        strokeOpacity="0.7"
                        strokeWidth="2.2"
                      />
                      <circle cx={c.dotX} cy={c.dotY} r="4" fill={c.color} />
                    </g>
                  );
                }
                if (activeDoc.shape === 'sketchbook') {
                  return (
                    <g key={c.id}>
                      <path
                        d={c.d}
                        fill="none"
                        stroke={c.color}
                        strokeWidth="3.2"
                        strokeLinecap="round"
                      />
                      <path
                        d={c.sketchD}
                        fill="none"
                        stroke={c.color}
                        strokeOpacity="0.55"
                        strokeWidth="1.6"
                        strokeDasharray="6 4"
                        strokeLinecap="round"
                      />
                      <circle
                        cx={c.dotX}
                        cy={c.dotY}
                        r="5"
                        fill="#ffffff"
                        stroke={c.color}
                        strokeWidth="2.5"
                      />
                    </g>
                  );
                }
                return (
                  <g key={c.id}>
                    <path
                      d={c.d}
                      fill="none"
                      stroke={c.color}
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeOpacity="0.85"
                    />
                    <circle cx={c.dotX} cy={c.dotY} r="5" fill={c.color} />
                  </g>
                );
              })}
            </svg>

            {activeDoc.subjects.length === 0 ? (
              /* Empty Canvas — Instant Quick-Write + Templates + Tracks */
              <div className="relative z-10 flex flex-col items-center justify-center py-10 px-4 text-center space-y-6">
                <div
                  ref={centerHubRef}
                  className={`px-8 py-6 rounded-[2rem] shadow-lg max-w-sm w-full space-y-2 ${
                    isBwMode
                      ? 'bg-white text-slate-900 border-2 border-slate-900'
                      : 'bg-slate-900 text-white border-2 border-emerald-400'
                  }`}
                >
                  <div
                    className={`text-xs font-bold ${
                      isBwMode ? 'text-slate-700' : 'text-emerald-400'
                    }`}
                  >
                    المركز الرئيسي للخريطة
                  </div>
                  <input
                    type="text"
                    value={activeDoc.title}
                    onChange={(e) =>
                      updateActiveDoc((d) => ({ ...d, title: e.target.value }))
                    }
                    className={`w-full text-center text-2xl font-black bg-transparent border-b focus:border-emerald-400 focus:outline-none pb-1 ${
                      isBwMode
                        ? 'text-slate-900 border-slate-300'
                        : 'text-white border-white/20'
                    }`}
                  />
                  <div
                    className={`text-xs ${
                      isBwMode ? 'text-slate-700' : 'text-slate-300'
                    }`}
                  >
                    إعداد: {activeDoc.studentName}
                  </div>
                </div>

                <div className="max-w-xl w-full space-y-4">
                  <h3
                    className={`text-lg font-black ${
                      isBwMode ? 'text-slate-900' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    ابدأ خريطتك من الصفر واكتب موادك بنفسك خلال ثوانٍ
                  </h3>

                  {/* Quick Comma-Separated Subject Writer */}
                  <form
                    onSubmit={handleQuickAddSubjectsFromEmpty}
                    className="no-print flex flex-col sm:flex-row gap-2 max-w-lg mx-auto"
                  >
                    <input
                      type="text"
                      value={quickSubjectsLine}
                      onChange={(e) => setQuickSubjectsLine(e.target.value)}
                      placeholder="اكتب مادة أو أكثر مفصولة بفاصلة: الإنجليزي، الفيزياء، الكيمياء..."
                      className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      className="px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black whitespace-nowrap shrink-0"
                    >
                      + أضف للخريطة
                    </button>
                  </form>

                  <p
                    className={`text-xs leading-relaxed ${
                      isBwMode ? 'text-slate-700' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    أو أضف كل مادة مع اختيار اللون والإيموجي يدوياً، أو ابدأ من القوالب الذكية والشعب الدراسية:
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1 no-print">
                    <button
                      type="button"
                      onClick={openAddSubjectModal}
                      className="px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black flex items-center gap-1.5 transition-opacity hover:opacity-90"
                    >
                      <Plus className="w-4 h-4" />
                      <span>إضافة مادة مع لون وإيموجي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveStudioPanel('templates')}
                      className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black flex items-center gap-1.5 hover:border-emerald-500 transition-colors"
                    >
                      <LayoutTemplate className="w-4 h-4 text-emerald-500" />
                      <span>قوالب جاهزة متطورة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveStudioPanel('tracks')}
                      className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black flex items-center gap-1.5 hover:border-emerald-500 transition-colors"
                    >
                      <Layers className="w-4 h-4 text-emerald-500" />
                      <span>مواد الشعبة فارغة</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : activeDoc.shape === 'hierarchical_org' ? (
              /* Layout Mode: Top-Down Hierarchical Tree */
              <div className="relative z-10 space-y-10">
                <div className="flex justify-center pt-1">
                  <div
                    ref={centerHubRef}
                    className={`w-full max-w-md px-6 py-4 rounded-2xl text-center space-y-1.5 shadow-md ${
                      isBwMode
                        ? 'bg-white text-slate-900 border-2 border-slate-900'
                        : 'bg-slate-900 text-white border-2 border-emerald-500'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-black ${
                        isBwMode ? 'text-slate-700' : 'text-emerald-400'
                      }`}
                    >
                      هيكل الخريطة الهرمي · {SCOPE_LABELS[activeDoc.scope]}
                    </div>
                    <input
                      type="text"
                      value={activeDoc.title}
                      onChange={(e) =>
                        updateActiveDoc((d) => ({ ...d, title: e.target.value }))
                      }
                      aria-label="عنوان الخريطة الذهنية"
                      className={`w-full text-center text-xl sm:text-2xl font-black bg-transparent border-b focus:border-emerald-400 focus:outline-none pb-1 ${
                        isBwMode
                          ? 'text-slate-900 border-slate-300'
                          : 'text-white border-white/20'
                      }`}
                    />
                    <div
                      className={`text-[11px] tabular-nums ${
                        isBwMode ? 'text-slate-700' : 'text-slate-300'
                      }`}
                    >
                      {activeDoc.subjects.length} محاور · {completedBranches}/
                      {totalBranches} فرع رئيسي
                      {totalSubBranches > 0 ? ` · ${totalSubBranches} فرعي` : ''}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-start">
                  {activeDoc.subjects.map((subj, idx) =>
                    renderSubjectCard(subj, idx)
                  )}
                </div>
              </div>
            ) : activeDoc.shape === 'bullet_outline' ? (
              /* Layout Mode: Multi-Level Editorial Outline Document */
              <div className="relative z-10 space-y-5 max-w-4xl mx-auto">
                <div
                  ref={centerHubRef}
                  className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isBwMode
                      ? 'bg-white text-slate-900 border-2 border-slate-900'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-1 flex-1">
                    <div
                      className={`text-[11px] font-black ${
                        isBwMode
                          ? 'text-slate-700'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      المخطط التفصيلي الشجري · {SCOPE_LABELS[activeDoc.scope]}
                    </div>
                    <input
                      type="text"
                      value={activeDoc.title}
                      onChange={(e) =>
                        updateActiveDoc((d) => ({ ...d, title: e.target.value }))
                      }
                      aria-label="عنوان الخريطة الذهنية"
                      className={`w-full text-xl sm:text-2xl font-black bg-transparent border-b focus:border-emerald-500 focus:outline-none pb-1 ${
                        isBwMode
                          ? 'text-slate-900 border-slate-300'
                          : 'text-slate-900 dark:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    />
                  </div>
                  <div
                    className={`text-xs font-bold tabular-nums shrink-0 ${
                      isBwMode ? 'text-slate-900' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {activeDoc.subjects.length} أقسام · {completedBranches}/
                    {totalBranches} بند
                    {totalSubBranches > 0 ? ` · ${totalSubBranches} فرعي` : ''}
                  </div>
                </div>

                <div className="space-y-4">
                  {activeDoc.subjects.map((subj, idx) =>
                    renderSubjectCard(subj, idx)
                  )}
                </div>
              </div>
            ) : activeDoc.shape === 'cornell_grid' ? (
              /* Layout Mode: Cornell Note-Taking Study Grid */
              <div className="relative z-10 space-y-5">
                <div
                  ref={centerHubRef}
                  className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isBwMode
                      ? 'bg-white text-slate-900 border-2 border-slate-900'
                      : 'bg-slate-900 text-white border-slate-800'
                  }`}
                >
                  <div className="space-y-1 flex-1">
                    <div
                      className={`text-[11px] font-black ${
                        isBwMode ? 'text-slate-700' : 'text-amber-400'
                      }`}
                    >
                      خريطة كورنيل للدراسة والملاحظات · {SCOPE_LABELS[activeDoc.scope]}
                    </div>
                    <input
                      type="text"
                      value={activeDoc.title}
                      onChange={(e) =>
                        updateActiveDoc((d) => ({ ...d, title: e.target.value }))
                      }
                      aria-label="عنوان الخريطة الذهنية"
                      className={`w-full text-xl sm:text-2xl font-black bg-transparent border-b focus:border-emerald-400 focus:outline-none pb-1 ${
                        isBwMode
                          ? 'text-slate-900 border-slate-300'
                          : 'text-white border-white/15'
                      }`}
                    />
                  </div>
                  <div
                    className={`text-xs font-bold tabular-nums shrink-0 ${
                      isBwMode ? 'text-slate-900' : 'text-slate-300'
                    }`}
                  >
                    {completedBranches}/{totalBranches} منجز
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeDoc.subjects.map((subj, idx) =>
                      renderSubjectCard(subj, idx)
                    )}
                  </div>

                  {/* Cornell Summary & Takeaways Sidebar */}
                  <aside
                    className={`lg:col-span-4 p-5 rounded-2xl border-2 border-dashed space-y-4 ${
                      isBwMode
                        ? 'bg-white border-slate-900 text-slate-900'
                        : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-400/70 dark:border-amber-700/60'
                    }`}
                  >
                    <h4
                      className={`text-sm font-black ${
                        isBwMode
                          ? 'text-slate-900'
                          : 'text-amber-900 dark:text-amber-300'
                      }`}
                    >
                      ملخص وخلاصة المذاكرة (Cornell Cue)
                    </h4>
                    <textarea
                      value={activeDoc.motto}
                      onChange={(e) =>
                        updateActiveDoc((d) => ({ ...d, motto: e.target.value }))
                      }
                      rows={4}
                      placeholder="اكتب هنا أهم الخلاصات والقوانين أو الأسئلة المفتوحة للمراجعة السريعة..."
                      className={`w-full p-3 rounded-xl border text-xs font-bold leading-relaxed focus:outline-none ${
                        isBwMode
                          ? 'bg-white border-slate-900 text-slate-900'
                          : 'bg-white/90 dark:bg-slate-900/90 border-amber-200 dark:border-amber-800 text-slate-800 dark:text-slate-100 focus:border-emerald-500'
                      }`}
                    />
                    <div
                      className={`pt-3 border-t text-xs font-bold space-y-1 tabular-nums ${
                        isBwMode
                          ? 'border-slate-300 text-slate-900'
                          : 'border-amber-200 dark:border-amber-800/60 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex justify-between">
                        <span>المواد المضافة:</span>
                        <span>{activeDoc.subjects.length}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>الأهداف الرئيسية:</span>
                        <span>
                          {completedBranches}/{totalBranches}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>الفروع الفرعية:</span>
                        <span>{totalSubBranches}</span>
                      </div>
                    </div>
                  </aside>
                </div>
              </div>
            ) : activeDoc.shape === 'timeline_roadmap' ? (
              /* Layout Mode: Sequential Timeline Roadmap */
              <div className="relative z-10 space-y-6">
                <div
                  ref={centerHubRef}
                  className={`p-5 sm:p-6 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isBwMode
                      ? 'bg-white text-slate-900 border-2 border-slate-900'
                      : 'bg-slate-900 text-white border-slate-700'
                  }`}
                >
                  <div className="space-y-1 flex-1">
                    <div
                      className={`text-[11px] font-black ${
                        isBwMode ? 'text-slate-700' : 'text-emerald-400'
                      }`}
                    >
                      مسار خطة المذاكرة · {SCOPE_LABELS[activeDoc.scope]}
                    </div>
                    <input
                      type="text"
                      value={activeDoc.title}
                      onChange={(e) =>
                        updateActiveDoc((d) => ({ ...d, title: e.target.value }))
                      }
                      aria-label="عنوان الخريطة الذهنية"
                      className={`w-full text-xl sm:text-2xl font-black bg-transparent border-b focus:border-emerald-400 focus:outline-none pb-1 ${
                        isBwMode
                          ? 'text-slate-900 border-slate-300'
                          : 'text-white border-white/15'
                      }`}
                    />
                  </div>
                  <div
                    className={`flex items-center gap-4 text-xs tabular-nums shrink-0 ${
                      isBwMode ? 'text-slate-900' : 'text-slate-300'
                    }`}
                  >
                    <div>
                      <span className="block text-[10px] opacity-75">المواد</span>
                      <strong className="text-base font-black">
                        {activeDoc.subjects.length}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] opacity-75">الإنجاز الكلي</span>
                      <strong
                        className={`text-base font-black ${
                          isBwMode ? 'text-slate-900' : 'text-emerald-400'
                        }`}
                      >
                        {totalBranches > 0
                          ? Math.round((completedBranches / totalBranches) * 100)
                          : 0}
                        % ({completedBranches}/{totalBranches})
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {activeDoc.subjects.map((subj, idx) =>
                    renderSubjectCard(subj, idx)
                  )}
                </div>
              </div>
            ) : activeDoc.shape === 'kanban_board' ? (
              /* Layout Mode: Structured Multi-Column Kanban Board */
              <div className="relative z-10 space-y-6">
                <div
                  ref={centerHubRef}
                  className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isBwMode
                      ? 'bg-white border-2 border-slate-900 text-slate-900'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-1 flex-1">
                    <div
                      className={`text-[11px] font-black ${
                        isBwMode
                          ? 'text-slate-800'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      لوحة التنظيم الشاملة · {SCOPE_LABELS[activeDoc.scope]}
                    </div>
                    <input
                      type="text"
                      value={activeDoc.title}
                      onChange={(e) =>
                        updateActiveDoc((d) => ({ ...d, title: e.target.value }))
                      }
                      aria-label="عنوان الخريطة الذهنية"
                      className={`w-full text-xl sm:text-2xl font-black bg-transparent border-b focus:border-emerald-500 focus:outline-none pb-1 ${
                        isBwMode
                          ? 'text-slate-900 border-slate-300'
                          : 'text-slate-900 dark:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    />
                  </div>
                  <div className="flex items-center gap-3 min-w-[200px]">
                    <div className="flex-1">
                      <div className="flex justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 tabular-nums">
                        <span>التقدم العام</span>
                        <span>
                          {completedBranches}/{totalBranches}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isBwMode ? 'bg-slate-900' : 'bg-emerald-500'
                          }`}
                          style={{
                            width: `${
                              totalBranches > 0
                                ? Math.round((completedBranches / totalBranches) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
                  {activeDoc.subjects.map((subj, idx) =>
                    renderSubjectCard(subj, idx)
                  )}
                </div>
              </div>
            ) : (
              /* Symmetrical 3-Column Mind Map Grid: Right Branches — Central Hub — Left Branches */
              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
                {/* Right Column Subjects */}
                <div className="lg:col-span-4 space-y-5 order-2 lg:order-1">
                  {rightSubjects.map((subj) => {
                    const globalIdx = activeDoc.subjects.findIndex(
                      (x) => x.id === subj.id
                    );
                    return renderSubjectCard(subj, globalIdx);
                  })}
                </div>

                {/* Central Hub */}
                <div className="lg:col-span-4 flex flex-col items-center justify-center order-1 lg:order-2 py-4">
                  <div
                    ref={centerHubRef}
                    className={`w-full max-w-xs p-6 text-center space-y-2.5 transition-all ${
                      isBwMode
                        ? `${
                            activeDoc.shape === 'radial_tree' ||
                            activeDoc.shape === 'radial_orbit'
                              ? 'rounded-full aspect-square flex flex-col items-center justify-center max-w-[230px]'
                              : 'rounded-2xl'
                          } bg-white text-slate-900 border-2 border-slate-900`
                        : activeDoc.shape === 'sketchbook'
                        ? 'rounded-[2.2rem] bg-slate-900 text-white border-4 border-dashed border-amber-400 shadow-lg'
                        : activeDoc.shape === 'organic_clouds'
                        ? 'rounded-[3rem] bg-slate-900 text-white border-4 border-emerald-400 shadow-xl'
                        : activeDoc.shape === 'formal_sheet'
                        ? 'rounded-2xl bg-slate-900 text-white border-2 border-slate-700 shadow-md'
                        : 'rounded-full aspect-square flex flex-col items-center justify-center bg-slate-900 text-white border-4 border-emerald-500 shadow-xl max-w-[230px]'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-black ${
                        isBwMode ? 'text-slate-700' : 'text-emerald-400'
                      }`}
                    >
                      {SCOPE_LABELS[activeDoc.scope]}
                    </div>
                    <input
                      type="text"
                      value={activeDoc.title}
                      onChange={(e) =>
                        updateActiveDoc((d) => ({ ...d, title: e.target.value }))
                      }
                      aria-label="عنوان الخريطة الذهنية"
                      className={`w-full text-center text-xl sm:text-2xl font-black bg-transparent border-b focus:border-emerald-400 focus:outline-none pb-1 ${
                        isBwMode
                          ? 'text-slate-900 border-slate-300'
                          : 'text-white border-white/20'
                      }`}
                    />
                    <div
                      className={`text-xs font-bold ${
                        isBwMode ? 'text-slate-700' : 'text-slate-300'
                      }`}
                    >
                      {activeDoc.studentName}
                    </div>
                    <div
                      className={`text-[11px] tabular-nums ${
                        isBwMode ? 'text-slate-700' : 'text-slate-400'
                      }`}
                    >
                      {activeDoc.subjects.length} مواد · {completedBranches}/
                      {totalBranches} منجز
                    </div>
                  </div>
                </div>

                {/* Left Column Subjects */}
                <div className="lg:col-span-4 space-y-5 order-3">
                  {leftSubjects.map((subj) => {
                    const globalIdx = activeDoc.subjects.findIndex(
                      (x) => x.id === subj.id
                    );
                    return renderSubjectCard(subj, globalIdx);
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sheet Bottom Motto & Platform Signature */}
        <div className="relative z-10 mt-8 pt-4 border-t border-dashed border-slate-300 dark:border-slate-700 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-right">
          <div
            className={`flex items-center gap-2 text-sm font-black ${
              isBwMode ? 'text-slate-900' : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            <PenTool
              className={`w-4 h-4 shrink-0 ${
                isBwMode ? 'text-slate-900' : 'text-emerald-500'
              }`}
            />
            <span>{activeDoc.motto}</span>
          </div>
          <div
            className={`text-[11px] font-bold ${
              isBwMode ? 'text-slate-800' : 'text-slate-400'
            }`}
          >
            Easy English مع مستر محمد رضوان · خريطة {activeDoc.studentName}
          </div>
        </div>
      </div>

      {/* Add / Edit Subject Modal */}
      {isSubjectModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto no-print"
          dir="rtl"
        >
          <form
            onSubmit={handleSaveSubjectModal}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                {editingSubject ? 'تعديل المادة' : 'إضافة مادة جديدة للخريطة'}
              </h3>
              <button
                type="button"
                onClick={() => setIsSubjectModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-black text-slate-700 dark:text-slate-300">
                اسم المادة أو القسم الرئيسي
              </label>
              <input
                type="text"
                value={subjNameInput}
                onChange={(e) => setSubjNameInput(e.target.value)}
                placeholder="مثال: اللغة الإنجليزية أو الفيزياء أو الوحدة الأولى..."
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                required
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black text-slate-700 dark:text-slate-300 block">
                اختر الإيموجي الخاص بالمادة ({subjEmojiInput})
              </label>
              <div className="grid grid-cols-10 gap-1.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 max-h-36 overflow-y-auto">
                {EMOJI_PICKER_LIST.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setSubjEmojiInput(em)}
                    className={`h-8 rounded-lg text-lg flex items-center justify-center transition-transform ${
                      subjEmojiInput === em
                        ? 'bg-emerald-500/20 ring-2 ring-emerald-500 scale-110'
                        : 'hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black text-slate-700 dark:text-slate-300 block">
                لون الفرع والبطاقة
              </label>
              <div className="grid grid-cols-4 gap-2">
                {SUBJECT_PALETTES.map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => setSubjColorInput(pal.id)}
                    className={`p-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all ${
                      subjColorInput === pal.id
                        ? 'ring-2 ring-emerald-500 border-emerald-500 bg-slate-50 dark:bg-slate-800'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0"
                      style={{ backgroundColor: pal.hex }}
                    />
                    <span className="truncate text-[11px] text-slate-700 dark:text-slate-200">
                      {pal.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsSubjectModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-black"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{editingSubject ? 'حفظ التعديل' : 'إضافة للخريطة'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Enhanced New Map Wizard Modal (Scratch / Smart Templates / Academic Tracks) */}
      {isNewMapModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto no-print"
          dir="rtl"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  إنشاء خريطة ذهنية جديدة
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  ابدأ خريطة فارغة من الصفر واكتب موادك، أو اختر قالباً جاهزاً أو شعبة دراسية
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsNewMapModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Segmented Mode Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setNewMapTab('scratch')}
                className={`py-2 px-3 rounded-lg text-xs font-black transition-colors ${
                  newMapTab === 'scratch'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                من الصفر واكتب موادك
              </button>
              <button
                type="button"
                onClick={() => setNewMapTab('templates')}
                className={`py-2 px-3 rounded-lg text-xs font-black transition-colors ${
                  newMapTab === 'templates'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                قوالب جاهزة ({MIND_MAP_STARTER_TEMPLATES.length})
              </button>
              <button
                type="button"
                onClick={() => setNewMapTab('tracks')}
                className={`py-2 px-3 rounded-lg text-xs font-black transition-colors ${
                  newMapTab === 'tracks'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                حسب الشعبة الدراسية
              </button>
            </div>

            {newMapTab === 'scratch' && (
              <form onSubmit={handleCreateNewScratchMap} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-black text-slate-700 dark:text-slate-300">
                    عنوان الخريطة الرئيسية
                  </label>
                  <input
                    type="text"
                    value={newMapTitleInput}
                    onChange={(e) => setNewMapTitleInput(e.target.value)}
                    placeholder="مثال: مراجعة الوحدة الثالثة أو خطة الأسبوع القادم"
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-black text-slate-700 dark:text-slate-300">
                    اكتب موادك الآن (اختياري — افصل بينها بفاصلة أو سطر جديد)
                  </label>
                  <textarea
                    rows={3}
                    value={newMapSubjectsInput}
                    onChange={(e) => setNewMapSubjectsInput(e.target.value)}
                    placeholder="مثال: اللغة الإنجليزية، الفيزياء، الكيمياء، الرياضيات&#10;(اتركه فارغاً إذا كنت تفضل إضافة كل مادة بلونها وإيموجيها لاحقاً)"
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-black text-slate-700 dark:text-slate-300 block mb-1.5">
                      المدى الزمني
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['daily', 'weekly', 'monthly'] as MindMapScope[]).map(
                        (sc) => (
                          <button
                            key={sc}
                            type="button"
                            onClick={() => setNewMapScope(sc)}
                            className={`py-2 rounded-xl text-xs font-black border ${
                              newMapScope === sc
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {SCOPE_LABELS[sc]}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-black text-slate-700 dark:text-slate-300 block mb-1.5">
                      شكل التخطيط المبدئي
                    </label>
                    <select
                      value={newMapShape}
                      onChange={(e) =>
                        setNewMapShape(e.target.value as MindMapShape)
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    >
                      {MIND_MAP_SHAPE_ITEMS.map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsNewMapModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-black"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>إنشاء الخريطة الآن</span>
                  </button>
                </div>
              </form>
            )}

            {newMapTab === 'templates' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-1">
                  {MIND_MAP_STARTER_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleLaunchTemplateAsNewMap(tpl)}
                      className="text-right p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 hover:border-emerald-500 border border-slate-200 dark:border-slate-700 transition-all space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        <span>{TEMPLATE_CATEGORY_LABELS[tpl.category]}</span>
                        <span className="tabular-nums text-slate-500">
                          {tpl.subjects.length === 0
                            ? 'فارغة'
                            : `${tpl.subjects.length} محاور`}
                        </span>
                      </div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        {tpl.title}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {tpl.subtitle}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {newMapTab === 'tracks' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ACADEMIC_TRACKS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => handleCreateTrackMap(tr.id)}
                    className="text-right p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 hover:border-emerald-500 border border-slate-200 dark:border-slate-700 transition-all space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-lg">{tr.badgeEmoji}</span>
                      <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                        {tr.subjects.length} مواد فارغة
                      </span>
                    </div>
                    <h4 className="text-sm font-black text-slate-900 dark:text-white">
                      {tr.label}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {tr.description}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Visual Shapes Gallery Modal */}
      <MindMapShapesGallery
        isOpen={isShapesGalleryOpen}
        activeShape={activeDoc.shape}
        onSelectShape={(shape: MindMapShape) => {
          updateActiveDoc((d) => ({ ...d, shape }));
          showToast('تم تغيير شكل الخريطة الذهنية بنجاح');
        }}
        onClose={() => setIsShapesGalleryOpen(false)}
      />

      {/* Branch Item, Word-Level Styler & Sub-Branches Modal */}
      <BranchItemEditorModal
        key={stylerTarget?.item.id || 'none'}
        isOpen={Boolean(stylerTarget)}
        item={stylerTarget?.item || null}
        subjectName={stylerTarget?.subjectName || ''}
        onClose={() => setStylerTarget(null)}
        onSave={handleSaveBranchItemStyle}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={
          deleteTarget?.type === 'map'
            ? 'تأكيد حذف الخريطة الذهنية'
            : 'تأكيد حذف المادة من الخريطة'
        }
        itemType={deleteTarget?.type === 'map' ? 'الخريطة الذهنية' : 'المادة'}
        itemName={
          deleteTarget?.type === 'map'
            ? deleteTarget.doc.title
            : deleteTarget?.type === 'subject'
            ? deleteTarget.subject.name
            : ''
        }
        warningNote={
          deleteTarget?.type === 'map'
            ? 'سيتم حذف هذه الخريطة بجميع موادها وفروعها نهائياً.'
            : 'سيتم حذف المادة وجميع الدروس المكتوبة بداخلها من هذه الخريطة.'
        }
      />
    </div>
  );
}
