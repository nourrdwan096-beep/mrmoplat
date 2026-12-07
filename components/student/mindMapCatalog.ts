'use client';

export type MindMapShape =
  | 'sketchbook'
  | 'radial_tree'
  | 'organic_clouds'
  | 'formal_sheet'
  | 'timeline_roadmap'
  | 'kanban_board'
  | 'hierarchical_org'
  | 'radial_orbit'
  | 'cornell_grid'
  | 'bullet_outline';

export type MindMapPaperStyle =
  | 'plain'
  | 'cream'
  | 'grid'
  | 'ruled'
  | 'dots'
  | 'english';

export type MindMapScope = 'daily' | 'weekly' | 'monthly';
export type MindMapPrintColorMode = 'color' | 'bw';
export type BranchPriority = 'normal' | 'high' | 'quick';

export interface WordStyleRule {
  index: number;
  color?: string;
  highlight?: string;
  bold?: boolean;
  underline?: boolean;
}

export interface MindMapSubBranchItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface MindMapBranchItem {
  id: string;
  text: string;
  completed: boolean;
  priority?: BranchPriority;
  scheduledDay?: number;
  lineColor?: string;
  lineHighlight?: string;
  bold?: boolean;
  wordStyles?: WordStyleRule[];
  subItems?: MindMapSubBranchItem[];
  notes?: string;
}

export interface MindMapSubjectNode {
  id: string;
  name: string;
  emoji: string;
  colorId: string;
  items: MindMapBranchItem[];
}

export interface MindMapDocument {
  id: string;
  title: string;
  studentName: string;
  scope: MindMapScope;
  trackId: string;
  shape: MindMapShape;
  fontId: string;
  paper: MindMapPaperStyle;
  motto: string;
  showCheckboxesInPrint: boolean;
  printColorMode?: MindMapPrintColorMode;
  subjects: MindMapSubjectNode[];
  updatedAt: string;
}

export function createSafeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  const arr = new Uint32Array(2);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    arr[0] = Date.now() & 0xffffffff;
    arr[1] = performance.now() | 0;
  }
  return `${prefix}_${arr[0].toString(36)}${arr[1].toString(36)}`;
}

export interface SubjectPalette {
  id: string;
  name: string;
  hex: string;
  softHex: string;
  headerBg: string;
  borderClass: string;
  softBg: string;
  textClass: string;
}

export const SUBJECT_PALETTES: SubjectPalette[] = [
  {
    id: 'sky',
    name: 'أزرق سماوي',
    hex: '#0284c7',
    softHex: '#e0f2fe',
    headerBg: 'bg-sky-600 text-white',
    borderClass: 'border-sky-400 dark:border-sky-600',
    softBg: 'bg-sky-50/70 dark:bg-sky-950/30',
    textClass: 'text-sky-700 dark:text-sky-300',
  },
  {
    id: 'orange',
    name: 'برتقالي دافئ',
    hex: '#ea580c',
    softHex: '#ffedd5',
    headerBg: 'bg-orange-600 text-white',
    borderClass: 'border-orange-400 dark:border-orange-600',
    softBg: 'bg-orange-50/70 dark:bg-orange-950/30',
    textClass: 'text-orange-700 dark:text-orange-300',
  },
  {
    id: 'emerald',
    name: 'أخضر زمردي',
    hex: '#059669',
    softHex: '#d1fae5',
    headerBg: 'bg-emerald-600 text-white',
    borderClass: 'border-emerald-400 dark:border-emerald-600',
    softBg: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'violet',
    name: 'بنفسجي ملكي',
    hex: '#7c3aed',
    softHex: '#ede9fe',
    headerBg: 'bg-violet-600 text-white',
    borderClass: 'border-violet-400 dark:border-violet-600',
    softBg: 'bg-violet-50/70 dark:bg-violet-950/30',
    textClass: 'text-violet-700 dark:text-violet-300',
  },
  {
    id: 'rose',
    name: 'أحمر وردي',
    hex: '#e11d48',
    softHex: '#ffe4e6',
    headerBg: 'bg-rose-600 text-white',
    borderClass: 'border-rose-400 dark:border-rose-600',
    softBg: 'bg-rose-50/70 dark:bg-rose-950/30',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
  {
    id: 'teal',
    name: 'تركوازي هادئ',
    hex: '#0d9488',
    softHex: '#ccfbf1',
    headerBg: 'bg-teal-600 text-white',
    borderClass: 'border-teal-400 dark:border-teal-600',
    softBg: 'bg-teal-50/70 dark:bg-teal-950/30',
    textClass: 'text-teal-700 dark:text-teal-300',
  },
  {
    id: 'amber',
    name: 'ذهبي كهرماني',
    hex: '#d97706',
    softHex: '#fef3c7',
    headerBg: 'bg-amber-600 text-white',
    borderClass: 'border-amber-400 dark:border-amber-600',
    softBg: 'bg-amber-50/70 dark:bg-amber-950/30',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  {
    id: 'indigo',
    name: 'نيلي عميق',
    hex: '#4f46e5',
    softHex: '#e0e7ff',
    headerBg: 'bg-indigo-600 text-white',
    borderClass: 'border-indigo-400 dark:border-indigo-600',
    softBg: 'bg-indigo-50/70 dark:bg-indigo-950/30',
    textClass: 'text-indigo-700 dark:text-indigo-300',
  },
];

export function getPaletteById(colorId: string): SubjectPalette {
  return SUBJECT_PALETTES.find((p) => p.id === colorId) || SUBJECT_PALETTES[0];
}

export interface TrackSubjectTemplate {
  name: string;
  emoji: string;
  colorId: string;
}

export interface AcademicTrackDefinition {
  id: string;
  label: string;
  description: string;
  badgeEmoji: string;
  subjects: TrackSubjectTemplate[];
}

export const ACADEMIC_TRACKS: AcademicTrackDefinition[] = [
  {
    id: 'science_bio',
    label: 'الشعبة العلمية (علمي علوم)',
    description: 'فيزياء، كيمياء، أحياء، جيولوجيا، واللغات — جاهزة لتخطيطك من الصفر',
    badgeEmoji: '🧬',
    subjects: [
      { name: 'الفيزياء', emoji: '⚛️', colorId: 'sky' },
      { name: 'الكيمياء', emoji: '🧪', colorId: 'orange' },
      { name: 'الأحياء', emoji: '🧬', colorId: 'emerald' },
      { name: 'الجيولوجيا', emoji: '🪨', colorId: 'amber' },
      { name: 'اللغة الإنجليزية', emoji: '🇬🇧', colorId: 'teal' },
      { name: 'اللغة العربية', emoji: '🪶', colorId: 'rose' },
      { name: 'اللغة الأجنبية الثانية', emoji: '🗣️', colorId: 'violet' },
    ],
  },
  {
    id: 'science_math',
    label: 'الشعبة العلمية (علمي رياضة)',
    description: 'فيزياء، كيمياء، رياضيات بحتة وتطبيقية، واللغات',
    badgeEmoji: '📐',
    subjects: [
      { name: 'الفيزياء', emoji: '⚛️', colorId: 'sky' },
      { name: 'الكيمياء', emoji: '🧪', colorId: 'orange' },
      { name: 'الرياضيات البحتة', emoji: '📐', colorId: 'violet' },
      { name: 'الرياضيات التطبيقية', emoji: '⚙️', colorId: 'indigo' },
      { name: 'اللغة الإنجليزية', emoji: '🇬🇧', colorId: 'teal' },
      { name: 'اللغة العربية', emoji: '🪶', colorId: 'rose' },
      { name: 'اللغة الأجنبية الثانية', emoji: '🗣️', colorId: 'amber' },
    ],
  },
  {
    id: 'literary',
    label: 'الشعبة الأدبية',
    description: 'تاريخ، جغرافيا، فلسفة ومنطق، علم نفس واجتماع، واللغات',
    badgeEmoji: '🏛️',
    subjects: [
      { name: 'التاريخ', emoji: '🏛️', colorId: 'amber' },
      { name: 'الجغرافيا', emoji: '🗺️', colorId: 'emerald' },
      { name: 'الفلسفة والمنطق', emoji: '🦉', colorId: 'violet' },
      { name: 'علم النفس والاجتماع', emoji: '🧠', colorId: 'rose' },
      { name: 'اللغة الإنجليزية', emoji: '🇬🇧', colorId: 'teal' },
      { name: 'اللغة العربية', emoji: '🪶', colorId: 'orange' },
      { name: 'اللغة الأجنبية الثانية', emoji: '🗣️', colorId: 'sky' },
    ],
  },
  {
    id: 'azhar',
    label: 'الأزهر الشريف (علمي / أدبي)',
    description: 'القرآن الكريم، التفسير والحديث والفقه، النحو والصرف والبلاغة، والإنجليزي',
    badgeEmoji: '🕌',
    subjects: [
      { name: 'القرآن الكريم وتفسيره', emoji: '📖', colorId: 'emerald' },
      { name: 'الحديث والفقه', emoji: '🕌', colorId: 'teal' },
      { name: 'التوحيد والسيرة', emoji: '🌙', colorId: 'amber' },
      { name: 'النحو والصرف', emoji: '✒️', colorId: 'rose' },
      { name: 'البلاغة والأدب', emoji: '📜', colorId: 'orange' },
      { name: 'اللغة الإنجليزية', emoji: '🇬🇧', colorId: 'sky' },
      { name: 'المواد العلمية / الثقافية', emoji: '🎓', colorId: 'violet' },
    ],
  },
  {
    id: 'prep',
    label: 'المرحلة الإعدادية',
    description: 'اللغة العربية، اللغة الإنجليزية، الرياضيات، العلوم، الدراسات والحاسب',
    badgeEmoji: '🎒',
    subjects: [
      { name: 'اللغة الإنجليزية', emoji: '🇬🇧', colorId: 'teal' },
      { name: 'اللغة العربية', emoji: '📖', colorId: 'rose' },
      { name: 'الرياضيات', emoji: '🧮', colorId: 'violet' },
      { name: 'العلوم', emoji: '🔬', colorId: 'emerald' },
      { name: 'الدراسات الاجتماعية', emoji: '🌍', colorId: 'amber' },
      { name: 'تكنولوجيا المعلومات', emoji: '💻', colorId: 'sky' },
    ],
  },
];

export interface MindMapTemplateBranchBlueprint {
  text: string;
  priority?: BranchPriority;
  subItems?: string[];
}

export interface MindMapTemplateSubjectBlueprint {
  name: string;
  emoji: string;
  colorId: string;
  items: MindMapTemplateBranchBlueprint[];
}

export interface MindMapStarterTemplate {
  id: string;
  title: string;
  subtitle: string;
  category: 'blank' | 'english' | 'revision' | 'planning';
  defaultShape: MindMapShape;
  defaultScope: MindMapScope;
  defaultPaper: MindMapPaperStyle;
  defaultMotto: string;
  subjects: MindMapTemplateSubjectBlueprint[];
}

export const MIND_MAP_STARTER_TEMPLATES: MindMapStarterTemplate[] = [
  {
    id: 'blank_zero',
    title: 'خريطة فارغة من الصفر',
    subtitle: 'لوحة بيضاء كاملة — اكتب اسم خريطتك وأضف موادك وفروعك الفرعية بحرية تامة',
    category: 'blank',
    defaultShape: 'sketchbook',
    defaultScope: 'weekly',
    defaultPaper: 'cream',
    defaultMotto: 'خطوة صغيرة كل يوم .. تصنع فرقاً كبيراً',
    subjects: [],
  },
  {
    id: 'english_unit_master',
    title: 'تقسيم وحدة اللغة الإنجليزية (نظام مستر رضوان)',
    subtitle: 'هيكل كامل لأي Unit في الإنجليزي: كلمات، قواعد، مهارات فهم، وترجمة ومقال بفروع فرعية',
    category: 'english',
    defaultShape: 'hierarchical_org',
    defaultScope: 'weekly',
    defaultPaper: 'english',
    defaultMotto: 'Practice makes progress — إتقان الإنجليزي بالاستمرار',
    subjects: [
      {
        name: 'Vocabulary & Collocations',
        emoji: '🇬🇧',
        colorId: 'teal',
        items: [
          {
            text: 'الكلمات الأساسية والتعبيرات (Key Vocab)',
            priority: 'high',
            subItems: ['حفظ المتلازمات اللفظية Collocations', 'حروف الجر الخاصة بكل فعل', 'المترادفات والمضادات Synonyms & Antonyms'],
          },
          {
            text: 'ملاحظات لغوية ومشتقات (Language Notes)',
            subItems: ['الفرق بين الكلمات المتشابهة', 'Prefixes & Suffixes المشتقات'],
          },
        ],
      },
      {
        name: 'Grammar & Structures',
        emoji: '📐',
        colorId: 'sky',
        items: [
          {
            text: 'شرح القاعدة الأساسية والأزمنة',
            priority: 'high',
            subItems: ['حالات الإثبات والنفي والسؤال', 'الكلمات الدالة والاستخدام الخاص'],
          },
          {
            text: 'تريكات الامتحان والحالات الشاذة',
            priority: 'quick',
            subItems: ['حل 30 جملة تطبيقية على القاعدة', 'تجميع الأخطاء المتكررة في كشكول الملاحظات'],
          },
        ],
      },
      {
        name: 'Skills & Comprehension',
        emoji: '📖',
        colorId: 'emerald',
        items: [
          {
            text: 'قطعة الفهم (Reading Comprehension)',
            subItems: ['استخراج الأفكار الرئيسية', 'فهم الضمائر والروابط داخل النص'],
          },
          {
            text: 'سؤال القصة / المواقف والتفكير النقدي',
            subItems: ['مراجعة أهم أحداث الفصل المقرر'],
          },
        ],
      },
      {
        name: 'Translation & Essay',
        emoji: '✒️',
        colorId: 'violet',
        items: [
          {
            text: 'الترجمة (English ↔ Arabic)',
            subItems: ['بناء الجملة الصحيحة وتجنب الترجمة الحرفية'],
          },
          {
            text: 'كتابة المقال (Essay Writing)',
            subItems: ['تجهيز جمل افتتاحية وخاتمة قوية', 'استخدام روابط منطقية مناسبة'],
          },
        ],
      },
    ],
  },
  {
    id: 'exam_night_rescue',
    title: 'خريطة مراجعة ليلة الامتحان المركزة',
    subtitle: 'تقسيم ذكي لأهم النقاط، القوانين، التريكات، وحل النماذج الشاملة بدون تشتت',
    category: 'revision',
    defaultShape: 'timeline_roadmap',
    defaultScope: 'daily',
    defaultPaper: 'grid',
    defaultMotto: 'التركيز في الأهم ثم المهم هو مفتاح الدرجة النهائية',
    subjects: [
      {
        name: 'ثوابت وأساسيات المنهج',
        emoji: '📌',
        colorId: 'rose',
        items: [
          {
            text: 'مراجعة التعريفات والمفاهيم الأساسية',
            priority: 'high',
            subItems: ['القوانين والعلاقات الرياضية', 'المقارنات الجوهرية بين الأبواب'],
          },
          {
            text: 'قراءة الملخص النهائي السريع',
            priority: 'quick',
          },
        ],
      },
      {
        name: 'أفكار المستويات العليا والتريكات',
        emoji: '💡',
        colorId: 'amber',
        items: [
          {
            text: 'مراجعة الأسئلة الصعبة السابقة',
            priority: 'high',
            subItems: ['الأفكار التي أخطأت فيها سابقاً', 'تحويلات الوحدات أو صيغ الأسئلة المخادعة'],
          },
        ],
      },
      {
        name: 'حل امتحانات شاملة وتوقيت',
        emoji: '⏱️',
        colorId: 'emerald',
        items: [
          {
            text: 'حل نموذجين بنظام التوقيت الكامل',
            priority: 'high',
            subItems: ['النموذج الأول + تصحيح فوري', 'النموذج الثاني + حصر النواقص'],
          },
        ],
      },
      {
        name: 'الهدوء والجاهزية قبل اللجنة',
        emoji: '🎯',
        colorId: 'indigo',
        items: [
          {
            text: 'تثبيت الملاحظات الأخيرة قبل النوم',
            subItems: ['تجهيز الأدوات والراحة الذهنية الكافية'],
          },
        ],
      },
    ],
  },
  {
    id: 'deep_subject_tree',
    title: 'تفريغ مادة واحدة بعمق (شجرة الأبواب)',
    subtitle: 'مثالية لتلخيص مادة واحدة بفصولها ودروسها وفروع كل درس في ورقة واحدة للطباعة',
    category: 'revision',
    defaultShape: 'bullet_outline',
    defaultScope: 'monthly',
    defaultPaper: 'ruled',
    defaultMotto: 'منظم التفاصيل يمتلك الصورة الكاملة',
    subjects: [
      {
        name: 'الباب / الوحدة الأولى',
        emoji: '1️⃣',
        colorId: 'sky',
        items: [
          {
            text: 'الدرس الأول: المفهوم والتأسيس',
            subItems: ['نقاط الشرح الرئيسية', 'أهم الأمثلة التطبيقية'],
          },
          {
            text: 'الدرس الثاني: التطبيقات والمسائل',
            subItems: ['قوانين الحل', 'تمارين متنوعة'],
          },
        ],
      },
      {
        name: 'الباب / الوحدة الثانية',
        emoji: '2️⃣',
        colorId: 'emerald',
        items: [
          {
            text: 'الدرس الأول: الأفكار المحورية',
            subItems: ['المصطلحات المهمة', 'ملاحظات التميز'],
          },
        ],
      },
      {
        name: 'البنك التدريبي والمراجعة',
        emoji: '📚',
        colorId: 'orange',
        items: [
          {
            text: 'تجميع أسئلة السنوات السابقة',
            priority: 'high',
            subItems: ['أسئلة الاختيار من متعدد', 'الأسئلة المقالية والتفسيرية'],
          },
        ],
      },
    ],
  },
  {
    id: 'weekly_priority_board',
    title: 'خطة الأسبوع المتوازنة (توزيع المجهود)',
    subtitle: 'لوحة منظمة لتوزيع مواد الفهم، الحفظ، الواجبات، والامتحانات الدورية طوال الأسبوع',
    category: 'planning',
    defaultShape: 'kanban_board',
    defaultScope: 'weekly',
    defaultPaper: 'dots',
    defaultMotto: 'خطة أسبوعية واضحة = مذاكرة هادئة ونتيجة مضمونة',
    subjects: [
      {
        name: 'مواد تحتاج تركيزاً وحلاً',
        emoji: '🔥',
        colorId: 'rose',
        items: [
          {
            text: 'حصة مذاكرة مركزة صباحاً',
            priority: 'high',
            subItems: ['فهم الشرح دون مقاطعة', 'تطبيق عملي بـ 20 سؤالاً'],
          },
        ],
      },
      {
        name: 'اللغات والمراجعة التراكمية',
        emoji: '🗣️',
        colorId: 'teal',
        items: [
          {
            text: 'مراجعة الكلمات والقواعد يومياً (30 د)',
            subItems: ['اللغة الإنجليزية', 'اللغة العربية والأجنبية الثانية'],
          },
        ],
      },
      {
        name: 'الواجبات والمنصة الأسبوعية',
        emoji: '💻',
        colorId: 'indigo',
        items: [
          {
            text: 'متابعة محاضرات مستر محمد رضوان',
            priority: 'high',
            subItems: ['مشاهدة المحاضرة وتدوين الملاحظات', 'تسليم الواجب واجتياز الكويز'],
          },
        ],
      },
    ],
  },
  {
    id: 'cornell_study_map',
    title: 'خريطة كورنيل للمراجعة والتحليل',
    subtitle: 'تقسيم علمي للموضوعات والأسئلة الجوهرية والنقاط الصعبة مع عمود الخلاصة النهائية',
    category: 'planning',
    defaultShape: 'cornell_grid',
    defaultScope: 'daily',
    defaultPaper: 'plain',
    defaultMotto: 'افهم الفكرة، اختبر نفسك، ثم لخّصها في سطرين',
    subjects: [
      {
        name: 'المفاهيم والمحاور الأساسية',
        emoji: '🧠',
        colorId: 'violet',
        items: [
          {
            text: 'النقطة المحورية الأولى',
            priority: 'high',
            subItems: ['تعريف مختصر', 'مثال تطبيقي مباشر'],
          },
        ],
      },
      {
        name: 'أسئلة اختبر نفسك',
        emoji: '❓',
        colorId: 'amber',
        items: [
          {
            text: 'أسئلة علل / ماذا يحدث / استنتج',
            subItems: ['إجابة نموذجية مختصرة'],
          },
        ],
      },
    ],
  },
];

export function buildDocumentFromTemplate(
  template: MindMapStarterTemplate,
  studentName: string,
  customTitle?: string
): MindMapDocument {
  return {
    id: createSafeId('mm'),
    title: customTitle?.trim() || template.title,
    studentName: studentName || 'طالب المنصة',
    scope: template.defaultScope,
    trackId: 'science_bio',
    shape: template.defaultShape,
    fontId: 'cairo_jakarta',
    paper: template.defaultPaper,
    motto: template.defaultMotto,
    showCheckboxesInPrint: true,
    printColorMode: 'color',
    subjects: template.subjects.map((sub) => ({
      id: createSafeId('subj'),
      name: sub.name,
      emoji: sub.emoji,
      colorId: sub.colorId,
      items: sub.items.map((br) => ({
        id: createSafeId('item'),
        text: br.text,
        completed: false,
        priority: br.priority || 'normal',
        subItems: (br.subItems || []).map((st) => ({
          id: createSafeId('sub'),
          text: st,
          completed: false,
        })),
      })),
    })),
    updatedAt: new Date().toISOString(),
  };
}

export interface MindMapFontOption {
  id: string;
  label: string;
  category: 'handwritten' | 'formal';
  cssStack: string;
  canvasFontFamily: string;
  sampleAr: string;
  sampleEn: string;
}

export const MIND_MAP_FONTS: MindMapFontOption[] = [
  {
    id: 'marhey_caveat',
    label: 'خط يد مرسوم (قلم كراسة)',
    category: 'handwritten',
    cssStack: "'Marhey', 'Caveat', cursive, sans-serif",
    canvasFontFamily: "Marhey, Caveat, Cairo, sans-serif",
    sampleAr: 'خطتي للمذاكرة',
    sampleEn: 'Study Plan',
  },
  {
    id: 'ruqaa_patrick',
    label: 'خط رقعة يدوي وقلم جاف',
    category: 'handwritten',
    cssStack: "'Aref Ruqaa', 'Patrick Hand', cursive, serif",
    canvasFontFamily: "'Aref Ruqaa', 'Patrick Hand', Cairo, serif",
    sampleAr: 'بالقلم والورقة',
    sampleEn: 'Hand Notes',
  },
  {
    id: 'kufi_architect',
    label: 'كوفي هندسي + رسم معماري',
    category: 'handwritten',
    cssStack: "'Reem Kufi', 'Architects Daughter', cursive, sans-serif",
    canvasFontFamily: "'Reem Kufi', 'Architects Daughter', Cairo, sans-serif",
    sampleAr: 'خريطة منظمة',
    sampleEn: 'Sketch Map',
  },
  {
    id: 'cairo_jakarta',
    label: 'خط كمبيوتر حديث وواضح',
    category: 'formal',
    cssStack: "'Cairo', 'Plus Jakarta Sans', sans-serif",
    canvasFontFamily: "Cairo, 'Plus Jakarta Sans', sans-serif",
    sampleAr: 'تنسيق رقمي أنيق',
    sampleEn: 'Modern Sans',
  },
  {
    id: 'tajawal_outfit',
    label: 'كمبيوتر متناسق للطباعة',
    category: 'formal',
    cssStack: "'Tajawal', 'Outfit', sans-serif",
    canvasFontFamily: "Tajawal, Outfit, sans-serif",
    sampleAr: 'منصة مستر محمد رضوان',
    sampleEn: 'Easy English',
  },
  {
    id: 'amiri_lora',
    label: 'خط أكاديمي كلاسيكي (أدبي)',
    category: 'formal',
    cssStack: "'Amiri', 'Lora', serif",
    canvasFontFamily: "Amiri, Lora, serif",
    sampleAr: 'مراجعة شاملة',
    sampleEn: 'Classic Print',
  },
  {
    id: 'ibm_mono',
    label: 'خط تقني دقيق (جداول ومسائل)',
    category: 'formal',
    cssStack: "'IBM Plex Sans Arabic', 'JetBrains Mono', monospace",
    canvasFontFamily: "'IBM Plex Sans Arabic', 'JetBrains Mono', monospace",
    sampleAr: 'أهداف محددة',
    sampleEn: 'Unit 01 - Grammar',
  },
];

export const EMOJI_PICKER_LIST: string[] = [
  '🇬🇧', '⚛️', '🧪', '🧬', '📐', '🧮', '🪶', '📖', '🕌', '🌙',
  '🏛️', '🗺️', '🦉', '🧠', '🪨', '🔬', '🌍', '💻', '⚙️', '🗣️',
  '✒️', '📜', '🎓', '📝', '🎯', '⭐', '🔥', '💡', '📌', '📚',
  '🏆', '🧭', '🎨', '📊', '🧩', '🔭', '⚖️', '🕰️', '🏅', '✨',
];

export const INK_COLORS = [
  { id: 'default', label: 'افتراضي تلقائي', value: '' },
  { id: 'ink_blue', label: 'حبر أزرق', value: '#1d4ed8' },
  { id: 'ink_red', label: 'حبر أحمر', value: '#dc2626' },
  { id: 'ink_green', label: 'حبر أخضر', value: '#047857' },
  { id: 'ink_purple', label: 'حبر بنفسجي', value: '#7c3aed' },
  { id: 'ink_orange', label: 'حبر برتقالي', value: '#c2410c' },
  { id: 'ink_teal', label: 'حبر تركوازي', value: '#0f766e' },
  { id: 'ink_gold', label: 'حبر ذهبي داكن', value: '#b45309' },
];

export const HIGHLIGHT_COLORS = [
  { id: 'none', label: 'بدون تظليل', value: '' },
  { id: 'hl_yellow', label: 'فسفوري أصفر', value: '#fef08a' },
  { id: 'hl_mint', label: 'فسفوري نعناعي', value: '#bbf7d0' },
  { id: 'hl_sky', label: 'فسفوري سماوي', value: '#bae6fd' },
  { id: 'hl_pink', label: 'فسفوري وردي', value: '#fbcfe8' },
  { id: 'hl_lavender', label: 'فسفوري لافندر', value: '#ddd6fe' },
  { id: 'hl_peach', label: 'فسفوري خوخي', value: '#fed7aa' },
];
