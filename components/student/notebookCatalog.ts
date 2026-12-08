'use client';

export type NoteCategory = 'general' | 'grammar' | 'vocab' | 'mistakes' | 'writing';
export type NotePaperStyle = 'english' | 'ruled' | 'cream' | 'dots' | 'grid' | 'plain';
export type NoteFontId = 'modern' | 'handwritten' | 'classical' | 'english_hand' | 'mono';
export type NotebookPrintColorMode = 'color' | 'bw';

export interface VocabCard {
  id: string;
  front: string;
  back: string;
  mastered?: boolean;
}

export interface NotePage {
  id: string;
  title: string;
  content: string;
  color: string;
  accentHex?: string;
  icon: string;
  date: string;
  category?: NoteCategory;
  isPinned?: boolean;
  paperStyle?: NotePaperStyle;
  fontId?: NoteFontId;
  sideNote?: string;
  vocabCards?: VocabCard[];
  updatedAt?: string;
}

export const NOTE_THEMES = [
  {
    id: 'amber',
    label: 'كهرماني دافئ',
    swatch: '#d97706',
    borderClass: 'border-amber-300 dark:border-amber-800/60',
    tintClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    legacyValue:
      'bg-amber-100 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100 border-amber-300 dark:border-amber-800/60',
  },
  {
    id: 'blue',
    label: 'أزرق سماوي',
    swatch: '#0284c7',
    borderClass: 'border-sky-300 dark:border-sky-800/60',
    tintClass: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
    legacyValue:
      'bg-blue-100 dark:bg-blue-950/40 text-blue-950 dark:text-blue-100 border-blue-300 dark:border-blue-800/60',
  },
  {
    id: 'emerald',
    label: 'أخضر زمردي',
    swatch: '#059669',
    borderClass: 'border-emerald-300 dark:border-emerald-800/60',
    tintClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    legacyValue:
      'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100 border-emerald-300 dark:border-emerald-800/60',
  },
  {
    id: 'rose',
    label: 'وردي هادئ',
    swatch: '#e11d48',
    borderClass: 'border-rose-300 dark:border-rose-800/60',
    tintClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
    legacyValue:
      'bg-rose-100 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100 border-rose-300 dark:border-rose-800/60',
  },
  {
    id: 'violet',
    label: 'بنفسجي ملكي',
    swatch: '#7c3aed',
    borderClass: 'border-violet-300 dark:border-violet-800/60',
    tintClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
    legacyValue:
      'bg-violet-100 dark:bg-violet-950/40 text-violet-950 dark:text-violet-100 border-violet-300 dark:border-violet-800/60',
  },
  {
    id: 'slate',
    label: 'رمادي كلاسيكي',
    swatch: '#475569',
    borderClass: 'border-slate-300 dark:border-slate-700',
    tintClass: 'bg-slate-500/10 text-slate-700 dark:text-slate-300',
    legacyValue:
      'bg-slate-100 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700',
  },
];

export const CATEGORIES: { id: NoteCategory; label: string }[] = [
  { id: 'general', label: 'عام' },
  { id: 'grammar', label: 'قواعد Grammar' },
  { id: 'vocab', label: 'كلمات Vocab' },
  { id: 'mistakes', label: 'أخطاء شائعة' },
  { id: 'writing', label: 'تعبير ومقال' },
];

export const PAPER_STYLES: { id: NotePaperStyle; label: string }[] = [
  { id: 'english', label: 'مسطر إنجليزي' },
  { id: 'ruled', label: 'مسطر عادي' },
  { id: 'cream', label: 'ورق دافئ' },
  { id: 'dots', label: 'نقطي' },
  { id: 'grid', label: 'مربعات' },
  { id: 'plain', label: 'أبيض نقي' },
];

export const NOTE_FONTS: { id: NoteFontId; label: string; cssFont: string }[] = [
  { id: 'modern', label: 'عصري مرتب', cssFont: "'Cairo', 'Tajawal', sans-serif" },
  { id: 'handwritten', label: 'خط يدوي عربي', cssFont: "'Marhey', 'Cairo', cursive, sans-serif" },
  { id: 'classical', label: 'كلاسيكي فاخر', cssFont: "'Amiri', 'Cairo', serif" },
  { id: 'english_hand', label: 'خط كراسة إنجليزي', cssFont: "'Patrick Hand', 'Cairo', sans-serif" },
  { id: 'mono', label: 'أكاديمي دقيق', cssFont: "'JetBrains Mono', 'Cairo', monospace" },
];

export const NOTE_ICONS = ['📝', '💡', '🇬🇧', '⭐', '🎯', '📚', '🧠', '✨', '🔥', '📌'];

export const STUDY_LAYOUT_SNIPPETS: { id: string; label: string; html: string }[] = [
  {
    id: 'vocab_table',
    label: '+ جدول مفردات',
    html: `<table style="width:100%;border-collapse:collapse;margin:8px 0;"><thead><tr><th style="border:1px solid #cbd5e1;padding:6px 10px;text-align:right;">الكلمة / المصطلح</th><th style="border:1px solid #cbd5e1;padding:6px 10px;text-align:right;">المعنى</th><th style="border:1px solid #cbd5e1;padding:6px 10px;text-align:right;">مثال توضيحي</th></tr></thead><tbody><tr><td style="border:1px solid #cbd5e1;padding:6px 10px;">...</td><td style="border:1px solid #cbd5e1;padding:6px 10px;">...</td><td style="border:1px solid #cbd5e1;padding:6px 10px;">...</td></tr></tbody></table><p><br></p>`,
  },
  {
    id: 'grammar_box',
    label: '+ قاعدة ومثال',
    html: `<p><strong>📌 القاعدة الأساسية:</strong> اكتب شرح القاعدة هنا...</p><p><strong>✅ أمثلة تطبيقية:</strong></p><ul><li>مثال 1: ...</li><li>مثال 2: ...</li></ul><p><strong>💡 ملاحظة هامة:</strong> ...</p><p><br></p>`,
  },
  {
    id: 'mistake_compare',
    label: '+ خطأ وصواب',
    html: `<p><strong style="color:#dc2626;">❌ الخطأ الشائع:</strong> اكتب الجملة الخاطئة...</p><p><strong style="color:#16a34a;">✅ الصواب:</strong> اكتب التصحيح مع السبب...</p><p><br></p>`,
  },
  {
    id: 'checklist',
    label: '+ نقاط مراجعة',
    html: `<p><strong>🎯 نقاط مراجعة سريعة:</strong></p><ul><li>النقطة الأولى...</li><li>النقطة الثانية...</li></ul><p><br></p>`,
  },
];

export interface NotebookTemplatePreset {
  id: string;
  label: string;
  description: string;
  icon: string;
  category: NoteCategory;
  paperStyle: NotePaperStyle;
  fontId: NoteFontId;
  colorIndex: number;
  suggestedTitle: string;
  sideNote: string;
  html: string;
}

export const NOTEBOOK_TEMPLATES: NotebookTemplatePreset[] = [
  {
    id: 'blank',
    label: 'صفحة حرة من الصفر',
    description: 'ورقة نظيفة تماماً لتكتب بحريتك الكاملة.',
    icon: '📝',
    category: 'general',
    paperStyle: 'english',
    fontId: 'modern',
    colorIndex: 0,
    suggestedTitle: '',
    sideNote: '',
    html: '',
  },
  {
    id: 'cornell',
    label: 'نموذج كورنيل للدراسة',
    description: 'ملخص منظم مع نقاط أساسية وخلاصة الدرس.',
    icon: '📚',
    category: 'general',
    paperStyle: 'ruled',
    fontId: 'modern',
    colorIndex: 1,
    suggestedTitle: 'ملخص درس: ',
    sideNote: 'أهم 3 نقاط لازم تفتكرها في الامتحان:\n1. \n2. \n3. ',
    html: `<p><strong>🎯 الفكرة الرئيسية للدرس:</strong></p><p>اكتب ملخص الفكرة هنا...</p><p><strong>📝 الشرح التفصيلي:</strong></p><ul><li>النقطة الأولى...</li><li>النقطة الثانية...</li></ul><p><strong>🔑 خلاصة المذاكرة:</strong> جملة واحدة تلخص الدرس.</p>`,
  },
  {
    id: 'grammar_mastery',
    label: 'إتقان قاعدة Grammar',
    description: 'تركيب القاعدة + الاستخدام + حالات الاستثناء.',
    icon: '🎯',
    category: 'grammar',
    paperStyle: 'english',
    fontId: 'english_hand',
    colorIndex: 4,
    suggestedTitle: 'Grammar Rule: ',
    sideNote: 'انتبه للكلمات الدالة والشواذ الخاصة بالقاعدة!',
    html: `<p><strong>📐 Form / التكوين:</strong></p><p>Subject + ...</p><p><strong>✅ Usage & Examples:</strong></p><ul><li>Example 1: ...</li><li>Example 2: ...</li></ul><p><strong style="color:#dc2626;">⚠️ Watch Out (تركات الامتحان):</strong></p><p>اكتب الفخ أو الملاحظة الدقيقة هنا...</p>`,
  },
  {
    id: 'vocab_bank',
    label: 'بنك كلمات ومشتقات',
    description: 'جدول منظم للمرادفات والمتضادات وحروف الجر.',
    icon: '🇬🇧',
    category: 'vocab',
    paperStyle: 'grid',
    fontId: 'modern',
    colorIndex: 2,
    suggestedTitle: 'Vocabulary Unit: ',
    sideNote: 'اختبر نفسك في الكلمات بإضافة بطاقات حفظ أسفل الصفحة.',
    html: STUDY_LAYOUT_SNIPPETS[0].html,
  },
  {
    id: 'mistakes_clinic',
    label: 'عيادة الأخطاء الشائعة',
    description: 'قارن الخطأ بالصواب حتى لا يتكرر في الامتحان.',
    icon: '🔥',
    category: 'mistakes',
    paperStyle: 'cream',
    fontId: 'classical',
    colorIndex: 3,
    suggestedTitle: 'أخطاء وتصويبات مهمة: ',
    sideNote: 'راجع هذه الصفحة ليلة الامتحان!',
    html: STUDY_LAYOUT_SNIPPETS[2].html,
  },
];

export function createSafeNoteId(prefix = 'note'): string {
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
    }
    const bytes = new Uint32Array(2);
    crypto.getRandomValues(bytes);
    return `${prefix}_${bytes[0].toString(36)}_${bytes[1].toString(36)}`;
  }
  return `${prefix}_${Date.now()}`;
}

export function shuffleItems<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    let randIdx = i;
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      randIdx = buf[0] % (i + 1);
    } else {
      randIdx = Date.now() % (i + 1);
    }
    [arr[i], arr[randIdx]] = [arr[randIdx], arr[i]];
  }
  return arr;
}

export function stripHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(html: string): number {
  const plain = stripHtml(html);
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

export function getThemeByColor(colorVal?: string) {
  return (
    NOTE_THEMES.find((t) => t.legacyValue === colorVal || t.id === colorVal) ||
    NOTE_THEMES[0]
  );
}

export function getFontById(fontId?: NoteFontId) {
  return NOTE_FONTS.find((f) => f.id === fontId) || NOTE_FONTS[0];
}

export interface ExportTextBlock {
  kind: 'paragraph' | 'bullet' | 'tableRow';
  text: string;
  cells?: string[];
  isHeader?: boolean;
}

export function parseHtmlToExportBlocks(html: string): ExportTextBlock[] {
  if (!html || !html.trim()) return [];
  if (typeof DOMParser === 'undefined') {
    const plain = stripHtml(html);
    return plain ? [{ kind: 'paragraph', text: plain }] : [];
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return [];

    const blocks: ExportTextBlock[] = [];
    const walk = (node: Element) => {
      const tag = node.tagName.toLowerCase();
      if (tag === 'tr') {
        const cells = Array.from(node.querySelectorAll('th, td')).map((c) =>
          (c.textContent || '').replace(/\s+/g, ' ').trim()
        );
        if (cells.some(Boolean)) {
          blocks.push({
            kind: 'tableRow',
            text: cells.join(' | '),
            cells,
            isHeader: node.querySelector('th') !== null,
          });
        }
        return;
      }
      if (tag === 'li') {
        const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) blocks.push({ kind: 'bullet', text: `• ${t}` });
        return;
      }
      if (tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'blockquote') {
        const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) blocks.push({ kind: 'paragraph', text: t });
        return;
      }
      if (node.children.length > 0) {
        Array.from(node.children).forEach((child) => walk(child));
      } else {
        const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) blocks.push({ kind: 'paragraph', text: t });
      }
    };

    Array.from(root.children).forEach((el) => walk(el));
    if (blocks.length === 0) {
      const fallback = (root.textContent || '').replace(/\s+/g, ' ').trim();
      if (fallback) blocks.push({ kind: 'paragraph', text: fallback });
    }
    return blocks;
  } catch {
    const plain = stripHtml(html);
    return plain ? [{ kind: 'paragraph', text: plain }] : [];
  }
}
