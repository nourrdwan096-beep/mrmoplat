'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Palette,
  Edit3,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  CalendarPlus,
  GitBranch,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  MindMapBranchItem,
  MindMapPrintColorMode,
  MindMapShape,
  MindMapSubBranchItem,
  MindMapSubjectNode,
  getPaletteById,
} from './mindMapCatalog';

const SCHEDULE_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

interface StyledBranchTextProps {
  item: MindMapBranchItem;
  printColorMode?: MindMapPrintColorMode;
}

export function StyledBranchText({ item, printColorMode = 'color' }: StyledBranchTextProps) {
  const tokens = item.text.split(/(\s+)/);
  let wordCounter = -1;
  const isBw = printColorMode === 'bw';

  return (
    <span
      className={`leading-relaxed break-words ${
        item.bold ? 'font-extrabold' : 'font-semibold'
      } ${item.completed ? 'line-through opacity-60' : ''}`}
      style={
        isBw
          ? undefined
          : {
              color: item.lineColor || undefined,
              backgroundColor: item.lineHighlight || undefined,
              padding: item.lineHighlight ? '1px 6px' : undefined,
              borderRadius: item.lineHighlight ? '6px' : undefined,
            }
      }
    >
      {tokens.map((token, rawIdx) => {
        if (/^\s+$/.test(token)) {
          return <React.Fragment key={rawIdx}>{token}</React.Fragment>;
        }
        wordCounter += 1;
        const rule = item.wordStyles?.find((w) => w.index === wordCounter);
        if (!rule) {
          return <React.Fragment key={rawIdx}>{token}</React.Fragment>;
        }

        const resolvedColor = isBw
          ? undefined
          : rule.color
          ? rule.color
          : rule.highlight
          ? '#0f172a'
          : undefined;

        return (
          <span
            key={rawIdx}
            style={{
              color: resolvedColor,
              backgroundColor: isBw ? undefined : rule.highlight || undefined,
              fontWeight: rule.bold ? 800 : undefined,
              textDecoration: rule.underline ? 'underline' : undefined,
              padding: !isBw && rule.highlight ? '0 5px' : undefined,
              borderRadius: !isBw && rule.highlight ? '5px' : undefined,
            }}
          >
            {token}
          </span>
        );
      })}
    </span>
  );
}

interface SubjectNodeCardProps {
  subject: MindMapSubjectNode;
  shape: MindMapShape;
  stepIndex?: number;
  showCheckboxesInPrint: boolean;
  printColorMode?: MindMapPrintColorMode;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveSubject?: (subjectId: string, direction: 'up' | 'down') => void;
  onAddBranchItem: (subjectId: string, text: string) => void;
  onToggleBranchItem: (subjectId: string, itemId: string) => void;
  onDeleteBranchItem: (subjectId: string, itemId: string) => void;
  onMoveBranchItem?: (subjectId: string, itemId: string, direction: 'up' | 'down') => void;
  onAddSubBranchItem: (subjectId: string, itemId: string, text: string) => void;
  onToggleSubBranchItem: (subjectId: string, itemId: string, subItemId: string) => void;
  onEditSubBranchItem: (
    subjectId: string,
    itemId: string,
    subItemId: string,
    text: string
  ) => void;
  onDeleteSubBranchItem: (subjectId: string, itemId: string, subItemId: string) => void;
  onSendItemToSchedule?: (subject: MindMapSubjectNode, item: MindMapBranchItem, dayIndex: number) => void;
  onOpenItemStyler: (subjectId: string, item: MindMapBranchItem) => void;
  onEditSubject: (subject: MindMapSubjectNode) => void;
  onDeleteSubject: (subject: MindMapSubjectNode) => void;
  registerCardRef: (subjectId: string, el: HTMLDivElement | null) => void;
}

export function SubjectNodeCard({
  subject,
  shape,
  stepIndex,
  showCheckboxesInPrint,
  printColorMode = 'color',
  canMoveUp,
  canMoveDown,
  onMoveSubject,
  onAddBranchItem,
  onToggleBranchItem,
  onDeleteBranchItem,
  onMoveBranchItem,
  onAddSubBranchItem,
  onToggleSubBranchItem,
  onEditSubBranchItem,
  onDeleteSubBranchItem,
  onSendItemToSchedule,
  onOpenItemStyler,
  onEditSubject,
  onDeleteSubject,
  registerCardRef,
}: SubjectNodeCardProps) {
  const palette = getPaletteById(subject.colorId);
  const isBw = printColorMode === 'bw';

  const [newBranchText, setNewBranchText] = useState('');
  const [isAddingInline, setIsAddingInline] = useState(false);
  const [schedulePopoverItemId, setSchedulePopoverItemId] = useState<string | null>(null);

  // Sub-branch interactive controls per parent item
  const [activeSubAddItemId, setActiveSubAddItemId] = useState<string | null>(null);
  const [newSubText, setNewSubText] = useState('');
  const [collapsedSubIds, setCollapsedSubIds] = useState<Record<string, boolean>>({});
  const [editingSubState, setEditingSubState] = useState<{
    itemId: string;
    subItem: MindMapSubBranchItem;
    text: string;
  } | null>(null);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newBranchText.trim();
    if (!cleaned) return;
    onAddBranchItem(subject.id, cleaned);
    setNewBranchText('');
  };

  const handleSubAddSubmit = (e: React.FormEvent, itemId: string) => {
    e.preventDefault();
    const cleaned = newSubText.trim();
    if (!cleaned) return;
    onAddSubBranchItem(subject.id, itemId, cleaned);
    setNewSubText('');
  };

  const handleSubEditSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubState) return;
    const cleaned = editingSubState.text.trim();
    if (!cleaned) return;
    onEditSubBranchItem(
      subject.id,
      editingSubState.itemId,
      editingSubState.subItem.id,
      cleaned
    );
    setEditingSubState(null);
  };

  const completedCount = subject.items.filter((it) => it.completed).length;
  const totalCount = subject.items.length;
  const totalSubCount = subject.items.reduce(
    (sum, it) => sum + (it.subItems?.length || 0),
    0
  );
  const completedSubCount = subject.items.reduce(
    (sum, it) => sum + (it.subItems?.filter((s) => s.completed).length || 0),
    0
  );
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const isLightHeader =
    isBw ||
    shape === 'formal_sheet' ||
    shape === 'kanban_board' ||
    shape === 'cornell_grid' ||
    shape === 'bullet_outline';

  // Shape-specific container styles (strict B&W overrides if printColorMode === 'bw')
  const containerClasses = isBw
    ? 'rounded-2xl border-2 border-slate-900 bg-white text-slate-900 shadow-none'
    : shape === 'sketchbook'
    ? `rounded-3xl border-2 border-dashed ${palette.borderClass} bg-white/95 dark:bg-slate-900/95 shadow-sm`
    : shape === 'organic_clouds'
    ? `rounded-[2rem] border-2 ${palette.borderClass} ${palette.softBg} shadow-sm`
    : shape === 'formal_sheet' ||
      shape === 'kanban_board' ||
      shape === 'cornell_grid' ||
      shape === 'bullet_outline'
    ? 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs'
    : shape === 'radial_orbit'
    ? `rounded-3xl border-2 ${palette.borderClass} bg-white/95 dark:bg-slate-900/95 shadow-sm`
    : `rounded-2xl border ${palette.borderClass} bg-white/95 dark:bg-slate-900/95 shadow-sm`;

  const headerClasses = isBw
    ? 'px-4 py-2.5 border-b-2 border-slate-900 bg-slate-100 rounded-t-xl text-slate-900'
    : shape === 'organic_clouds'
    ? `${palette.headerBg} rounded-[1.4rem] px-4 py-2.5 shadow-sm`
    : shape === 'sketchbook'
    ? `${palette.headerBg} rounded-2xl px-4 py-2.5 border border-slate-900/15`
    : shape === 'formal_sheet' || shape === 'cornell_grid' || shape === 'bullet_outline'
    ? 'px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 rounded-t-2xl'
    : shape === 'kanban_board'
    ? 'px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 rounded-t-2xl'
    : `${palette.headerBg} rounded-xl px-4 py-2.5`;

  const iconAccentHex = isBw ? '#0f172a' : palette.hex;

  return (
    <div
      ref={(el) => registerCardRef(subject.id, el)}
      className={`${containerClasses} p-3.5 transition-all duration-200 relative group break-inside-avoid flex flex-col justify-between mm-subject-card`}
      style={{
        borderTopWidth:
          !isBw &&
          (shape === 'formal_sheet' ||
            shape === 'kanban_board' ||
            shape === 'cornell_grid' ||
            shape === 'bullet_outline')
            ? '4px'
            : undefined,
        borderTopColor:
          !isBw &&
          (shape === 'formal_sheet' ||
            shape === 'kanban_board' ||
            shape === 'cornell_grid' ||
            shape === 'bullet_outline')
            ? palette.hex
            : undefined,
      }}
    >
      <div>
        {/* Subject Header */}
        <div className={`${headerClasses} flex items-center justify-between gap-2 mb-3 mm-subject-header`}>
          <div className="flex items-center gap-2 min-w-0">
            {(shape === 'timeline_roadmap' || shape === 'bullet_outline') &&
              typeof stepIndex === 'number' && (
                <span
                  className={`w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center tabular-nums shrink-0 ${
                    isLightHeader
                      ? 'bg-slate-900 text-white dark:bg-slate-700'
                      : 'bg-white/25 text-white'
                  }`}
                >
                  {String(stepIndex + 1).padStart(2, '0')}
                </span>
              )}
            <span
              className={`text-xl leading-none shrink-0 ${isBw ? 'grayscale' : ''}`}
              aria-hidden="true"
            >
              {subject.emoji}
            </span>
            <h4
              className={`text-base font-black truncate ${
                isBw
                  ? 'text-slate-900'
                  : isLightHeader
                  ? 'text-slate-900 dark:text-white'
                  : 'text-white'
              }`}
            >
              {subject.name}
            </h4>
          </div>

          <div className="flex items-center gap-1 shrink-0 no-print">
            {onMoveSubject && canMoveUp && (
              <button
                type="button"
                onClick={() => onMoveSubject(subject.id, 'up')}
                title="تقديم المادة"
                className={`p-1 rounded-lg transition-colors opacity-80 hover:opacity-100 ${
                  isLightHeader
                    ? 'text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700'
                    : 'text-white/90 hover:bg-white/20'
                }`}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            )}
            {onMoveSubject && canMoveDown && (
              <button
                type="button"
                onClick={() => onMoveSubject(subject.id, 'down')}
                title="تأخير المادة"
                className={`p-1 rounded-lg transition-colors opacity-80 hover:opacity-100 ${
                  isLightHeader
                    ? 'text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700'
                    : 'text-white/90 hover:bg-white/20'
                }`}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsAddingInline((prev) => !prev)}
              title="إضافة فرع جديد للمادة"
              className={`p-1.5 rounded-lg transition-colors ${
                isLightHeader
                  ? 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-500 hover:text-white'
                  : 'bg-white/20 hover:bg-white/30 text-white'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEditSubject(subject)}
              title="تعديل اسم المادة أو الإيموجي أو اللون"
              className={`p-1.5 rounded-lg transition-colors ${
                isLightHeader
                  ? 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-blue-500 hover:text-white'
                  : 'bg-white/20 hover:bg-white/30 text-white'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteSubject(subject)}
              title="حذف المادة من الخريطة"
              className={`p-1.5 rounded-lg transition-colors ${
                isLightHeader
                  ? 'bg-slate-200/80 dark:bg-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-500 hover:text-white'
                  : 'bg-white/20 hover:bg-rose-600 text-white'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Branch Items List */}
        <div className="space-y-2">
          {subject.items.length === 0 ? (
            <button
              type="button"
              onClick={() => setIsAddingInline(true)}
              className={`w-full py-3.5 px-3 rounded-xl border border-dashed text-xs font-bold transition-colors text-center no-print-border ${
                isBw
                  ? 'border-slate-500 text-slate-700 hover:border-slate-900'
                  : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400'
              }`}
            >
              + أضف أول فرع أو درس لهذه المادة
            </button>
          ) : (
            subject.items.map((item, itemIdx) => {
              const subItems = item.subItems || [];
              const isCollapsed = Boolean(collapsedSubIds[item.id]);
              const isAddingSubHere = activeSubAddItemId === item.id;
              const doneSubsHere = subItems.filter((s) => s.completed).length;

              return (
                <div key={item.id} className="space-y-1">
                  {/* Parent Branch Row */}
                  <div
                    className={`flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-xl transition-colors group/item ${
                      isBw
                        ? 'hover:bg-slate-100'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleBranchItem(subject.id, item.id)}
                        className={`mt-1 shrink-0 transition-transform active:scale-90 ${
                          !showCheckboxesInPrint ? 'no-print' : ''
                        }`}
                        title={item.completed ? 'تحديد كغير مكتمل' : 'تحديد كمكتمل'}
                      >
                        {item.completed ? (
                          <CheckCircle2
                            className="w-4 h-4"
                            style={{ color: iconAccentHex }}
                          />
                        ) : (
                          <Circle
                            className="w-4 h-4 opacity-75"
                            style={{ color: iconAccentHex }}
                          />
                        )}
                      </button>

                      {!showCheckboxesInPrint && (
                        <span
                          className="hidden print:inline-block mt-2 w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: iconAccentHex }}
                        />
                      )}

                      <div className="flex-1 min-w-0">
                        <div
                          onClick={() => onOpenItemStyler(subject.id, item)}
                          className={`text-sm cursor-pointer ${
                            isBw ? 'text-slate-900' : 'text-slate-800 dark:text-slate-100'
                          }`}
                          title="اضغط لتعديل النص أو تلوين كلمات محددة أو إدارة الفروع الفرعية"
                        >
                          <StyledBranchText item={item} printColorMode={printColorMode} />
                        </div>

                        {item.notes && (
                          <p
                            className={`text-[11px] mt-0.5 leading-snug ${
                              isBw ? 'text-slate-700' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {item.notes}
                          </p>
                        )}

                        {(item.priority === 'high' ||
                          item.priority === 'quick' ||
                          typeof item.scheduledDay === 'number' ||
                          subItems.length > 0) && (
                          <div
                            className={`flex flex-wrap items-center gap-2 text-[10px] font-bold mt-0.5 ${
                              isBw ? 'text-slate-700' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {item.priority === 'high' && (
                              <span className={isBw ? 'text-slate-900 underline' : 'text-rose-600 dark:text-rose-400'}>
                                مهم جداً
                              </span>
                            )}
                            {item.priority === 'quick' && (
                              <span className={isBw ? 'text-slate-800' : 'text-amber-600 dark:text-amber-400'}>
                                مراجعة سريعة
                              </span>
                            )}
                            {typeof item.scheduledDay === 'number' && (
                              <>
                                {(item.priority === 'high' || item.priority === 'quick') && (
                                  <span aria-hidden="true">·</span>
                                )}
                                <span className={isBw ? 'text-slate-900' : 'text-emerald-600 dark:text-emerald-400'}>
                                  جدول {SCHEDULE_DAYS[item.scheduledDay] || 'المذاكرة'}
                                </span>
                              </>
                            )}
                            {subItems.length > 0 && (
                              <>
                                {(item.priority === 'high' ||
                                  item.priority === 'quick' ||
                                  typeof item.scheduledDay === 'number') && (
                                  <span aria-hidden="true">·</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedSubIds((prev) => ({
                                      ...prev,
                                      [item.id]: !prev[item.id],
                                    }))
                                  }
                                  className="inline-flex items-center gap-0.5 hover:underline tabular-nums no-print"
                                >
                                  <span>
                                    {doneSubsHere}/{subItems.length} فرعي
                                  </span>
                                  {isCollapsed ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronUp className="w-3 h-3" />
                                  )}
                                </button>
                                <span className="hidden print:inline tabular-nums">
                                  {doneSubsHere}/{subItems.length} فرعي
                                </span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Parent Branch Quick Actions */}
                    <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover/item:opacity-100 transition-opacity shrink-0 no-print">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSubAddItemId((prev) =>
                            prev === item.id ? null : item.id
                          );
                          setCollapsedSubIds((prev) => ({ ...prev, [item.id]: false }));
                          setNewSubText('');
                        }}
                        title="إضافة فرع فرعي تحت هذا البند"
                        className={`p-1 rounded-lg transition-colors ${
                          isAddingSubHere
                            ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                            : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        }`}
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                      </button>

                      {onMoveBranchItem && itemIdx > 0 && (
                        <button
                          type="button"
                          onClick={() => onMoveBranchItem(subject.id, item.id, 'up')}
                          title="تحريك لأعلى"
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                      )}
                      {onMoveBranchItem && itemIdx < subject.items.length - 1 && (
                        <button
                          type="button"
                          onClick={() => onMoveBranchItem(subject.id, item.id, 'down')}
                          title="تحريك لأسفل"
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      )}

                      {onSendItemToSchedule && (
                        <button
                          type="button"
                          onClick={() =>
                            setSchedulePopoverItemId((prev) =>
                              prev === item.id ? null : item.id
                            )
                          }
                          title="إرسال البند إلى جدول المذاكرة"
                          className={`p-1 rounded-lg transition-colors ${
                            schedulePopoverItemId === item.id
                              ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          }`}
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenItemStyler(subject.id, item)}
                        title="تعديل النص وتلوين الكلمات والفروع"
                        className="p-1 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
                      >
                        <Palette className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBranchItem(subject.id, item.id)}
                        title="حذف البند"
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Nested Sub-Branches Tree */}
                  {((subItems.length > 0 && !isCollapsed) || isAddingSubHere) && (
                    <div
                      className={`mr-4 pr-3 space-y-1 border-r ${
                        isBw
                          ? 'border-slate-700'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {!isCollapsed &&
                        subItems.map((sub) => {
                          const isEditingThisSub =
                            editingSubState?.itemId === item.id &&
                            editingSubState?.subItem.id === sub.id;

                          return (
                            <div
                              key={sub.id}
                              className="flex items-start justify-between gap-2 py-0.5 px-1.5 rounded-lg group/sub hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                            >
                              {isEditingThisSub ? (
                                <form
                                  onSubmit={handleSubEditSave}
                                  className="flex items-center gap-1 flex-1"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingSubState.text}
                                    onChange={(e) =>
                                      setEditingSubState((prev) =>
                                        prev ? { ...prev, text: e.target.value } : null
                                      )
                                    }
                                    className="flex-1 min-w-0 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-emerald-500 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                                  />
                                  <button
                                    type="submit"
                                    className="p-1 rounded bg-emerald-600 text-white"
                                    title="حفظ"
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingSubState(null)}
                                    className="p-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200"
                                    title="إلغاء"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </form>
                              ) : (
                                <>
                                  <div className="flex items-start gap-1.5 min-w-0 flex-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onToggleSubBranchItem(subject.id, item.id, sub.id)
                                      }
                                      className={`mt-1 shrink-0 ${
                                        !showCheckboxesInPrint ? 'no-print' : ''
                                      }`}
                                      title={sub.completed ? 'إلغاء الإتمام' : 'تحديد كمكتمل'}
                                    >
                                      {sub.completed ? (
                                        <CheckCircle2
                                          className="w-3.5 h-3.5"
                                          style={{ color: iconAccentHex }}
                                        />
                                      ) : (
                                        <Circle
                                          className="w-3.5 h-3.5 opacity-60"
                                          style={{ color: iconAccentHex }}
                                        />
                                      )}
                                    </button>
                                    {!showCheckboxesInPrint && (
                                      <span
                                        className="hidden print:inline-block mt-2 w-1 h-1 rounded-full shrink-0"
                                        style={{ backgroundColor: iconAccentHex }}
                                      />
                                    )}
                                    <span
                                      onClick={() =>
                                        setEditingSubState({
                                          itemId: item.id,
                                          subItem: sub,
                                          text: sub.text,
                                        })
                                      }
                                      className={`text-xs leading-relaxed break-words cursor-pointer ${
                                        isBw
                                          ? 'text-slate-900 font-semibold'
                                          : 'text-slate-700 dark:text-slate-300 font-medium'
                                      } ${sub.completed ? 'line-through opacity-55' : ''}`}
                                      title="اضغط لتعديل الفرع الفرعي"
                                    >
                                      {sub.text}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover/sub:opacity-100 transition-opacity shrink-0 no-print">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingSubState({
                                          itemId: item.id,
                                          subItem: sub,
                                          text: sub.text,
                                        })
                                      }
                                      title="تعديل"
                                      className="p-0.5 rounded text-slate-400 hover:text-blue-600"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onDeleteSubBranchItem(subject.id, item.id, sub.id)
                                      }
                                      title="حذف الفرع الفرعي"
                                      className="p-0.5 rounded text-slate-400 hover:text-rose-600"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}

                      {isAddingSubHere && (
                        <form
                          onSubmit={(e) => handleSubAddSubmit(e, item.id)}
                          className="flex items-center gap-1 pt-0.5 no-print"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={newSubText}
                            onChange={(e) => setNewSubText(e.target.value)}
                            placeholder="اكتب فرعاً فرعياً واضغط Enter..."
                            className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                          />
                          {newSubText.trim() && (
                            <button
                              type="submit"
                              className="p-1 rounded-lg bg-emerald-600 text-white shrink-0"
                              title="إضافة فرعي"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSubAddItemId(null);
                              setNewSubText('');
                            }}
                            className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0"
                            title="إغلاق"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {/* Inline Day Picker for Sending Item to Study Schedule */}
                  {onSendItemToSchedule && schedulePopoverItemId === item.id && (
                    <div className="no-print mx-2 p-2 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-black text-slate-700 dark:text-slate-200">
                        <span>اختر اليوم لإضافته لجدول المذاكرة:</span>
                        <button
                          type="button"
                          onClick={() => setSchedulePopoverItemId(null)}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {SCHEDULE_DAYS.map((dayName, dayIdx) => (
                          <button
                            key={dayName}
                            type="button"
                            onClick={() => {
                              onSendItemToSchedule(subject, item, dayIdx);
                              setSchedulePopoverItemId(null);
                            }}
                            className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 text-[10px] font-bold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                          >
                            {dayName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="mt-2.5 space-y-2">
        {/* Inline Quick Add Main Branch Form */}
        {(isAddingInline || subject.items.length > 0) && (
          <form
            onSubmit={handleQuickAdd}
            className={`flex items-center gap-1.5 no-print ${
              isAddingInline ? '' : 'opacity-85 focus-within:opacity-100'
            }`}
          >
            <input
              type="text"
              value={newBranchText}
              onChange={(e) => setNewBranchText(e.target.value)}
              placeholder="اكتب درساً أو فرعاً واضغط Enter..."
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
            {newBranchText.trim() ? (
              <button
                type="submit"
                className="p-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                title="إضافة"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            ) : isAddingInline ? (
              <button
                type="button"
                onClick={() => setIsAddingInline(false)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0"
                title="إغلاق"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </form>
        )}

        {/* Per-Subject Progress Hairline */}
        {totalCount > 0 && (
          <div
            className={`pt-1.5 border-t flex items-center gap-2.5 ${
              isBw ? 'border-slate-300' : 'border-slate-100 dark:border-slate-800/70'
            }`}
          >
            <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: iconAccentHex,
                }}
              />
            </div>
            <span
              className={`text-[10px] font-bold tabular-nums shrink-0 ${
                isBw ? 'text-slate-900' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {completedCount}/{totalCount} · {progressPct}%
              {totalSubCount > 0 ? ` (${completedSubCount}/${totalSubCount} فرعي)` : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
