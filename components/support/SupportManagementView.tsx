'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Headphones,
  Search,
  Send,
  User,
  Phone,
  BookOpen,
  MessageSquare,
  AlertCircle,
  ShieldCheck,
  ChevronRight,
  UserCheck,
  Zap,
  RefreshCw,
  GraduationCap,
  Image as ImageIcon,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  fetchStaffTickets,
  getTicketMessages,
  addTicketMessage,
  updateTicketStatus,
  assignTicketToAssistant,
  SupportTicketData,
  TicketMessage,
} from '@/lib/supportService';
import { fetchAssistants } from '@/lib/teacherService';
import { fetchAllCourses, CourseData } from '@/lib/academicService';
import { MAX_SUPPORT_IMAGES } from '@/lib/supportAttachments';
import { compressSupportImage } from '@/lib/supportImageClient';
import SupportAttachmentViewer from './SupportAttachmentViewer';
import SupportImagePicker from './SupportImagePicker';

interface SupportManagementViewProps {
  viewMode: 'teacher' | 'assistant';
  assignedCourseIds?: string[];
  canManageAllCourses?: boolean;
  allowedTicketTypes?: Array<'academic' | 'technical'>;
}

const CANNED_RESPONSES = [
  'أهلاً بك يا بطل 🌟، تم فحص المشغل والمحتوى بنجاح. يُرجى تحديث الصفحة واختيار جودة مناسبة لسرعة الإنترنت.',
  'تم فحص مشكلتك وحلها وتجديد محاولة إضافية لك بنجاح 🎯 يمكنك الدخول الآن والاستمرار.',
  'سؤال ممتاز ومهم جداً! سيقوم المستر محمد رضوان بتوضيح هذه النقطة بالتفصيل في أقرب محاضرة إن شاء الله 💡',
  'تم التواصل معك وتوضيح النقطة المطلوبة بالكامل 📱 بالتوفيق والنجاح دائماً.',
];

export function SupportManagementView({
  viewMode,
  assignedCourseIds = [],
  canManageAllCourses = true,
  allowedTicketTypes,
}: SupportManagementViewProps) {
  const { currentUser, currentRole } = useAuth();
  const [tickets, setTickets] = useState<SupportTicketData[]>([]);
  const [courses, setCourses] = useState<CourseData[]>([]);
  const [assistants, setAssistants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const allowAcademic = !allowedTicketTypes || allowedTicketTypes.includes('academic');
  const allowTechnical = !allowedTicketTypes || allowedTicketTypes.includes('technical');
  const allowBothTypes = allowAcademic && allowTechnical;

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved' | 'closed'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'academic' | 'technical'>(
    allowBothTypes ? 'all' : allowAcademic ? 'academic' : 'technical'
  );
  const [courseFilter, setCourseFilter] = useState<string>('all');

  // Selected Ticket State
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketData | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [assigningAssistant, setAssigningAssistant] = useState(false);
  const [deepLinkChecked, setDeepLinkChecked] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Mobile View Toggle
  const [mobileActiveView, setMobileActiveView] = useState<'list' | 'chat'>('list');

  useEffect(() => {
    if (!allowBothTypes) {
      setTypeFilter(allowAcademic ? 'academic' : 'technical');
    }
  }, [allowBothTypes, allowAcademic]);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const role = (currentRole as any) || (viewMode === 'teacher' ? 'teacher' : 'assistant');
        const staffId = currentUser?.id || 'staff-master';
        const courseScope = viewMode === 'assistant' && !canManageAllCourses ? assignedCourseIds : [];

        const [staffTickets, allCourses, assistantsList] = await Promise.all([
          fetchStaffTickets(staffId, role, courseScope),
          fetchAllCourses(),
          viewMode === 'teacher' ? fetchAssistants() : Promise.resolve([]),
        ]);

        const scopedTickets = (staffTickets || []).filter((t) => {
          const tType = t.ticketType || t.ticket_type;
          if (allowedTicketTypes && !allowedTicketTypes.includes(tType as any)) {
            return false;
          }
          if (viewMode === 'assistant' && !canManageAllCourses) {
            const cid = (t.courseId || t.course_id || '') as string;
            if (cid && !assignedCourseIds.includes(cid)) {
              return false;
            }
          }
          return true;
        });

        const scopedCourses =
          viewMode === 'assistant' && !canManageAllCourses
            ? (allCourses || []).filter((c) => assignedCourseIds.includes(c.id))
            : allCourses || [];

        setTickets(scopedTickets);
        setCourses(scopedCourses);
        if (Array.isArray(assistantsList)) {
          setAssistants(assistantsList);
        }

        // Deep-link via ?ticketId= if present on initial load
        let deepLinked: SupportTicketData | undefined;
        if (!deepLinkChecked && typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const targetId = params.get('ticketId');
          if (targetId) {
            deepLinked = scopedTickets.find((t) => t.id === targetId);
            if (deepLinked) {
              setMobileActiveView('chat');
            }
          }
          setDeepLinkChecked(true);
        }

        setSelectedTicket((prev) => {
          if (deepLinked) return deepLinked;
          if (!prev) return scopedTickets.length > 0 ? scopedTickets[0] : null;
          const updated = scopedTickets.find((t) => t.id === prev.id);
          return updated || (scopedTickets.length > 0 ? scopedTickets[0] : null);
        });
      } catch (err) {
        console.error('Error loading support data:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      currentRole,
      viewMode,
      currentUser?.id,
      assignedCourseIds,
      canManageAllCourses,
      allowedTicketTypes,
      deepLinkChecked,
    ]
  );

  useEffect(() => {
    loadData();

    const handleUpdate = () => {
      loadData(true);
    };

    const interval = setInterval(() => {
      loadData(true);
    }, 6000);

    window.addEventListener('mr_radwan_support_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('focus', handleUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener('mr_radwan_support_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
    };
  }, [loadData]);

  // Load messages when selected ticket changes
  useEffect(() => {
    if (!selectedTicket?.id) return;
    let active = true;
    async function loadMsg(silent = false) {
      if (!silent) setMessagesLoading(true);
      try {
        const msgs = await getTicketMessages(selectedTicket!.id);
        if (active) setMessages(msgs || []);
      } catch (err) {
        console.error('Failed to load ticket messages:', err);
      } finally {
        if (active && !silent) setMessagesLoading(false);
      }
    }
    loadMsg();

    const interval = setInterval(() => {
      loadMsg(true);
    }, 4000);

    return () => {
      active = false;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTicket?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length === 0) return;
    e.preventDefault();
    const remaining = MAX_SUPPORT_IMAGES - attachedImages.length;
    if (remaining <= 0) {
      setActionError(`الحد الأقصى للصور في الرد الواحد هو ${MAX_SUPPORT_IMAGES} صور.`);
      return;
    }
    try {
      const next = [...attachedImages];
      for (const f of files.slice(0, remaining)) {
        const compressed = await compressSupportImage(f);
        if (!next.includes(compressed)) next.push(compressed);
      }
      setAttachedImages(next);
      setActionError(null);
    } catch (err: any) {
      setActionError(err?.message || 'تعذر لصق الصورة');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || (!replyText.trim() && attachedImages.length === 0) || isSending) return;

    const messageContent = replyText.trim();
    const imagesSnapshot = [...attachedImages];
    setIsSending(true);
    setActionError(null);

    try {
      const staffId = currentUser?.id || 'staff-master';
      const staffRole = (currentRole as any) || (viewMode === 'teacher' ? 'teacher' : 'assistant');
      const staffName =
        currentUser?.fullName || (viewMode === 'teacher' ? 'مستر محمد رضوان' : 'فريق المساعدين');

      const newMsg = await addTicketMessage(
        selectedTicket.id,
        {
          id: staffId,
          name: staffName,
          role: staffRole,
        },
        messageContent,
        undefined,
        undefined,
        imagesSnapshot
      );

      setMessages((prev) => {
        if (prev.some((m) => m.id === newMsg.id)) return prev;
        return [...prev, newMsg];
      });
      setReplyText('');
      setAttachedImages([]);

      if (selectedTicket.status === 'open') {
        setSelectedTicket((prev: any) => ({
          ...prev,
          status: 'in_progress',
          lastSenderRole: staffRole,
        }));
        setTickets((prev) =>
          prev.map((t) =>
            t.id === selectedTicket.id
              ? { ...t, status: 'in_progress', lastSenderRole: staffRole }
              : t
          )
        );
      }
    } catch (err: any) {
      console.error('Error sending reply:', err);
      setActionError(err?.message || 'حدث خطأ أثناء إرسال الرد، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSending(false);
    }
  };

  const handleStatusChange = async (newStatus: SupportTicketData['status']) => {
    if (!selectedTicket) return;
    setActionError(null);
    try {
      await updateTicketStatus(selectedTicket.id, newStatus, undefined, {
        id: currentUser?.id,
        name: currentUser?.fullName,
        role: currentRole || viewMode,
      });

      setSelectedTicket((prev: any) => ({ ...prev, status: newStatus }));
      setTickets((prev) =>
        prev.map((t) => (t.id === selectedTicket.id ? { ...t, status: newStatus } : t))
      );
    } catch (err: any) {
      console.error('Error changing ticket status:', err);
      setActionError(err?.message || 'حدث خطأ أثناء تحديث حالة التذكرة.');
    }
  };

  const handleAssignAssistant = async (assistantId: string) => {
    if (!selectedTicket) return;
    setAssigningAssistant(true);
    setActionError(null);
    try {
      const targetAsst = assistants.find((a) => a.id === assistantId);
      const asstName = targetAsst?.fullName || 'مساعد';

      await assignTicketToAssistant(selectedTicket.id, assistantId, asstName, {
        id: currentUser?.id,
        name: currentUser?.fullName,
        role: currentRole || viewMode,
      });

      setSelectedTicket((prev: any) => ({
        ...prev,
        assignedToAssistantId: assistantId,
        assignedAssistantName: asstName,
        status: 'in_progress',
      }));

      setTickets((prev) =>
        prev.map((t) =>
          t.id === selectedTicket.id
            ? {
                ...t,
                assignedToAssistantId: assistantId,
                assignedAssistantName: asstName,
                status: 'in_progress',
              }
            : t
        )
      );
    } catch (err: any) {
      console.error('Error assigning assistant:', err);
      setActionError(err?.message || 'حدث خطأ أثناء تعيين المساعد للتذكرة.');
    } finally {
      setAssigningAssistant(false);
    }
  };

  // Filtered Tickets
  const filteredTickets = tickets.filter((t) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchSubject = t.subject?.toLowerCase().includes(q);
      const matchStudent =
        t.studentName?.toLowerCase().includes(q) || t.student?.full_name?.toLowerCase().includes(q);
      const matchPhone = t.studentPhone?.includes(q) || t.student?.phone?.includes(q);
      const matchCourse = (t.courseContextLabel || t.courseTitle || '').toLowerCase().includes(q);
      const matchNum = String(t.ticketNumber || t.ticket_number).includes(q);
      if (!matchSubject && !matchStudent && !matchPhone && !matchCourse && !matchNum) return false;
    }

    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    const tType = t.ticketType || t.ticket_type;
    if (typeFilter !== 'all' && tType !== typeFilter) return false;

    const cId = t.courseId || t.course_id;
    if (courseFilter === 'none') {
      if (cId || t.isEnrolledInAnyCourse) return false;
    } else if (courseFilter !== 'all' && cId !== courseFilter) {
      return false;
    }

    return true;
  });

  // Stats Counters
  const openCount = tickets.filter((t) => t.status === 'open').length;
  const inProgressCount = tickets.filter((t) => t.status === 'in_progress').length;
  const resolvedCount = tickets.filter(
    (t) => t.status === 'resolved' || t.status === 'closed'
  ).length;
  const academicCount = tickets.filter(
    (t) => (t.ticketType || t.ticket_type) === 'academic'
  ).length;
  const technicalCount = tickets.filter(
    (t) => (t.ticketType || t.ticket_type) === 'technical'
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Stats Banner */}
      <div className="bg-gradient-to-l from-slate-900 via-slate-800 to-indigo-950 text-white rounded-3xl p-6 md:p-8 shadow-xl border border-slate-700/50">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-bold">
              <Headphones className="w-3.5 h-3.5" />
              <span>
                {viewMode === 'teacher'
                  ? 'مركز إدارة الدعم المتكامل - مستر محمد رضوان'
                  : 'بوابة الدعم الفني والأكاديمي'}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
              تذاكر الدعم الذكية والرد الفوري بالصور
            </h1>
            <p className="text-slate-300 text-xs md:text-sm max-w-2xl leading-relaxed">
              ربط كامل لكل تذكرة ببيانات الطالب وكورساته المسجلة، مع استقبال وإرسال الصور وتنبيهات خلفية فورية.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="p-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/10 text-white font-bold text-xs flex items-center gap-2 transition-all"
              title="تحديث البيانات"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">تحديث</span>
            </button>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-6 pt-6 border-t border-white/10">
          <div className="bg-white/5 rounded-2xl p-3 border border-white/5">
            <div className="text-[11px] font-bold text-slate-400">إجمالي التذاكر</div>
            <div className="text-xl font-black text-white mt-1">{tickets.length}</div>
          </div>
          <div className="bg-amber-500/10 rounded-2xl p-3 border border-amber-500/20">
            <div className="text-[11px] font-bold text-amber-300">مفتوحة (جديدة)</div>
            <div className="text-xl font-black text-amber-400 mt-1">{openCount}</div>
          </div>
          <div className="bg-blue-500/10 rounded-2xl p-3 border border-blue-500/20">
            <div className="text-[11px] font-bold text-blue-300">قيد المعالجة</div>
            <div className="text-xl font-black text-blue-400 mt-1">{inProgressCount}</div>
          </div>
          <div className="bg-emerald-500/10 rounded-2xl p-3 border border-emerald-500/20">
            <div className="text-[11px] font-bold text-emerald-300">تم الحل والمغلقة</div>
            <div className="text-xl font-black text-emerald-400 mt-1">{resolvedCount}</div>
          </div>
          <div className="bg-purple-500/10 rounded-2xl p-3 border border-purple-500/20 col-span-2 sm:col-span-1">
            <div className="text-[11px] font-bold text-purple-300">أكاديمي / فني</div>
            <div className="text-sm font-black text-purple-200 mt-1.5 flex items-center gap-2">
              <span className="text-emerald-400 font-bold">{academicCount} أكاديمي</span>
              <span>•</span>
              <span className="text-rose-400 font-bold">{technicalCount} فني</span>
            </div>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-500 hover:text-rose-700 px-2 py-0.5 text-xs font-black"
          >
            إغلاق
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
            <input
              type="text"
              placeholder="بحث بالطالب، الهاتف، الكورس، أو رقم التذكرة..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs md:text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <select
              value={statusFilter}
              onChange={(e: any) => setStatusFilter(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none"
            >
              <option value="all">جميع الحالات ({tickets.length})</option>
              <option value="open">مفتوحة / جديدة ({openCount})</option>
              <option value="in_progress">قيد المعالجة ({inProgressCount})</option>
              <option value="resolved">تم الحل ({resolvedCount})</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <select
              value={typeFilter}
              onChange={(e: any) => setTypeFilter(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none"
            >
              {allowBothTypes && <option value="all">كل الأنواع</option>}
              {allowAcademic && <option value="academic">أكاديمي فقط</option>}
              {allowTechnical && <option value="technical">فني فقط</option>}
            </select>
          </div>

          <div className="sm:col-span-3">
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none truncate"
            >
              <option value="all">جميع الكورسات</option>
              <option value="none">مسجل بالمنصة (بدون كورس)</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[640px]">
        {/* Tickets List */}
        <div
          className={`lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-sm flex flex-col ${
            mobileActiveView === 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 mb-3">
            <h2 className="font-black text-sm text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-indigo-500" />
              قائمة التذاكر ({filteredTickets.length})
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[640px] pr-1">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-400 font-bold animate-pulse">
                جاري تحميل التذاكر...
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 font-bold">
                لا توجد تذاكر تطابق الفلاتر المحددة.
              </div>
            ) : (
              filteredTickets.map((ticket) => {
                const isSelected = selectedTicket?.id === ticket.id;
                const isAcademic = (ticket.ticketType || ticket.ticket_type) === 'academic';
                const awaitingReply =
                  ticket.lastSenderRole === 'student' &&
                  (ticket.status === 'open' || ticket.status === 'in_progress');
                const courseText =
                  ticket.courseContextLabel ||
                  ticket.courseTitle ||
                  ticket.course?.title ||
                  'مسجل في المنصة (غير مشترك في كورس)';

                return (
                  <div
                    key={ticket.id}
                    onClick={() => {
                      setSelectedTicket(ticket);
                      setMobileActiveView('chat');
                    }}
                    className={`p-3.5 rounded-2xl border transition-all cursor-pointer text-right space-y-2 ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            isAcademic
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {isAcademic ? 'أكاديمي' : 'فني'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            ticket.status === 'open'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : ticket.status === 'in_progress'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                              : ticket.status === 'resolved'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {ticket.status === 'open'
                            ? 'مفتوحة'
                            : ticket.status === 'in_progress'
                            ? 'قيد المعالجة'
                            : ticket.status === 'resolved'
                            ? 'تم الحل'
                            : 'مغلقة'}
                        </span>
                        {awaitingReply && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-600 text-white">
                            بانتظار الرد
                          </span>
                        )}
                        {ticket.hasAttachments && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold"
                            title="تحتوي على صور مرفقة"
                          >
                            <ImageIcon className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        #{ticket.ticketNumber || ticket.ticket_number}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h4 className="font-bold text-xs md:text-sm text-slate-900 dark:text-white line-clamp-1">
                        {ticket.subject}
                      </h4>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span className="text-slate-700 dark:text-slate-200">
                          {ticket.studentName || ticket.student?.full_name || 'طالب مسجل'}
                        </span>
                        <span className="text-slate-400">•</span>
                        <span
                          className={`line-clamp-1 ${
                            ticket.isEnrolledInAnyCourse !== false
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {courseText}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/60 font-semibold">
                      <span>
                        {new Date(
                          ticket.updatedAt || ticket.createdAt || ticket.created_at || Date.now()
                        ).toLocaleDateString('ar-EG')}
                      </span>
                      {(ticket.assignedAssistantName || ticket.assigned_assistant?.full_name) && (
                        <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                          المكلف: {ticket.assignedAssistantName || ticket.assigned_assistant?.full_name}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Active Ticket Chat & Controls */}
        <div
          className={`lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 md:p-6 shadow-sm flex flex-col ${
            mobileActiveView === 'list' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {selectedTicket ? (
            <div className="flex flex-col h-full space-y-4">
              {/* Back button for mobile */}
              <button
                onClick={() => setMobileActiveView('list')}
                className="lg:hidden flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 pb-2 border-b border-slate-100 dark:border-slate-800"
              >
                <ChevronRight className="w-4 h-4" /> العودة لقائمة التذاكر
              </button>

              {/* Rich Student + Course Binding Header & Action Toolbar */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-black text-indigo-600 dark:text-indigo-400">
                        #{selectedTicket.ticketNumber || selectedTicket.ticket_number}
                      </span>
                      <h3 className="font-black text-base text-slate-900 dark:text-white">
                        {selectedTicket.subject}
                      </h3>
                    </div>

                    {/* Explicit Student Context Row */}
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
                        <User className="w-3.5 h-3.5 text-indigo-500" />
                        <span>
                          {selectedTicket.studentName || selectedTicket.student?.full_name || 'طالب مسجل بالمنصة'}
                        </span>
                      </span>

                      {(selectedTicket.studentPhone || selectedTicket.student?.phone) && (
                        <span className="inline-flex items-center gap-1 font-mono px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          <Phone className="w-3 h-3 text-emerald-500" />
                          {selectedTicket.studentPhone || selectedTicket.student?.phone}
                        </span>
                      )}

                      {selectedTicket.studentEducationSummary && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                          {selectedTicket.studentEducationSummary}
                        </span>
                      )}
                    </div>

                    {/* Explicit Course Binding Row */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border ${
                          selectedTicket.isEnrolledInAnyCourse !== false
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {selectedTicket.courseContextLabel ||
                            selectedTicket.courseTitle ||
                            selectedTicket.course?.title ||
                            'مسجل في المنصة (غير مشترك في كورس)'}
                        </span>
                      </span>

                      {selectedTicket.enrolledCourses &&
                        selectedTicket.enrolledCourses.length > 0 &&
                        selectedTicket.courseId && (
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            (إجمالي الكورسات المسجل بها: {selectedTicket.enrolledCourses.length})
                          </span>
                        )}
                    </div>
                  </div>

                  {/* Status Switcher */}
                  <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0 self-start">
                    <button
                      onClick={() => handleStatusChange('open')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                        selectedTicket.status === 'open'
                          ? 'bg-amber-500 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      مفتوحة
                    </button>
                    <button
                      onClick={() => handleStatusChange('in_progress')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                        selectedTicket.status === 'in_progress'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      قيد المعالجة
                    </button>
                    <button
                      onClick={() => handleStatusChange('resolved')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                        selectedTicket.status === 'resolved' || selectedTicket.status === 'closed'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      تم الحل ✓
                    </button>
                  </div>
                </div>

                {/* Assistant Assignment Dropdown (Teacher Mode) */}
                {viewMode === 'teacher' && assistants.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 font-bold flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-indigo-500" />
                      تكليف مساعد بهذه التذكرة:
                    </span>
                    <select
                      value={selectedTicket.assignedToAssistantId || ''}
                      onChange={(e) => e.target.value && handleAssignAssistant(e.target.value)}
                      disabled={assigningAssistant}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-indigo-500 outline-none"
                    >
                      <option value="">-- اختر المساعد --</option>
                      {assistants.map((asst) => (
                        <option key={asst.id} value={asst.id}>
                          {asst.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Chat Messages */}
              <div className="flex-1 overflow-y-auto p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 space-y-3 min-h-[260px] max-h-[380px]">
                {messagesLoading ? (
                  <div className="text-center py-12 text-xs text-slate-400 font-bold animate-pulse">
                    جاري تحميل الرسائل...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="text-center py-12 text-xs text-slate-400 font-bold">
                    لا توجد رسائل سابقة في هذه التذكرة.
                  </div>
                ) : (
                  messages.map((m) => {
                    const role = m.senderRole || m.sender_role;
                    const isStaff =
                      role === 'teacher' || role === 'assistant' || role === 'super_admin';
                    const msgAttachments = m.attachments || [];
                    const hidePlaceholderText =
                      msgAttachments.length > 0 && m.message?.trim() === '📎 صورة مرفقة';

                    return (
                      <div
                        key={m.id}
                        className={`flex gap-3 max-w-[85%] ${
                          isStaff ? 'mr-auto flex-row-reverse' : 'ml-auto'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 font-bold text-xs ${
                            isStaff
                              ? 'bg-indigo-600 text-white shadow-sm'
                              : 'bg-slate-300 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {isStaff ? <ShieldCheck className="w-4 h-4" /> : <User className="w-4 h-4" />}
                        </div>

                        <div
                          className={`rounded-2xl p-3.5 space-y-1.5 shadow-sm text-xs md:text-sm ${
                            isStaff
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[11px] font-bold">
                            <span
                              className={
                                isStaff ? 'text-indigo-100' : 'text-slate-600 dark:text-slate-300'
                              }
                            >
                              {m.senderName || (isStaff ? 'فريق الدعم' : 'الطالب')}
                            </span>
                            <span
                              className={`text-[10px] ${
                                isStaff ? 'text-indigo-200' : 'text-slate-400'
                              }`}
                            >
                              {new Date(m.createdAt || m.created_at || Date.now()).toLocaleTimeString(
                                'ar-EG',
                                {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: true,
                                }
                              )}
                            </span>
                          </div>

                          {!hidePlaceholderText && m.message && (
                            <p className="whitespace-pre-wrap leading-relaxed font-medium">
                              {m.message}
                            </p>
                          )}

                          <SupportAttachmentViewer
                            attachmentUrl={m.attachmentUrl || m.attachment_url}
                            attachments={msgAttachments}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Quick Canned Responses */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-500" />
                  <span>ردود سريعة جاهزة:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CANNED_RESPONSES.map((canned, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setReplyText(canned)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-indigo-600 text-[11px] font-semibold transition-all border border-slate-200 dark:border-slate-700 text-right line-clamp-1 max-w-[280px]"
                    >
                      {canned}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reply Input Form with Multi-Image Upload + Paste */}
              <form
                onSubmit={handleSendMessage}
                onPaste={handlePaste}
                className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800"
              >
                <SupportImagePicker
                  images={attachedImages}
                  onChange={setAttachedImages}
                  disabled={isSending}
                  compact
                  accent="indigo"
                />

                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage(e as unknown as React.FormEvent);
                      }
                    }}
                    placeholder="اكتب ردك الأكاديمي أو الفني للطالب هنا (أو الصق صورة Ctrl+V)..."
                    className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs md:text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                  />
                  <button
                    type="submit"
                    disabled={(!replyText.trim() && attachedImages.length === 0) || isSending}
                    className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs md:text-sm flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 self-end"
                  >
                    {isSending ? (
                      <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin"></span>
                    ) : (
                      <Send className="w-4 h-4 rtl:-scale-x-100" />
                    )}
                    <span>إرسال الرد</span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-12 text-slate-400">
              <Headphones className="w-12 h-12 text-slate-300 dark:text-slate-700 mb-3" />
              <h3 className="font-bold text-sm text-slate-700 dark:text-slate-300">
                اختر تذكرة من القائمة لعرض المحادثة والرد عليها
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-sm">
                يمكنك الرد بالرسائل والصور، تحويل الحالة إلى قيد المعالجة أو تم الحل، وتكليف المساعدين بكل سهولة.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
