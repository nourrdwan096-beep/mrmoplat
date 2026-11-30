'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import {
  HelpCircle,
  BookOpen,
  Wrench,
  Send,
  AlertCircle,
  Clock,
  ChevronRight,
  CheckCircle2,
  User,
  GraduationCap,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import {
  fetchStudentTickets,
  createSupportTicket,
  SupportTicketData,
} from '@/lib/supportService';
import { formatStudentEducationSummary, MAX_SUPPORT_IMAGES } from '@/lib/supportAttachments';
import { compressSupportImage } from '@/lib/supportImageClient';
import TicketChat from './TicketChat';
import SupportImagePicker from './SupportImagePicker';

export default function StudentSupportDashboard({
  currentUser,
  enrolledCourses = [],
}: {
  currentUser: any;
  enrolledCourses: { id: string; title: string }[];
}) {
  const [tickets, setTickets] = useState<SupportTicketData[]>([]);
  const [loading, setLoading] = useState(true);

  const [ticketType, setTicketType] = useState<'academic' | 'technical' | null>(null);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [priority, setPriority] = useState<'normal' | 'high' | 'urgent'>('normal');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketData | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'academic' | 'technical'>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [deepLinkChecked, setDeepLinkChecked] = useState(false);

  const loadTickets = useCallback(async () => {
    if (!currentUser?.id) return;
    try {
      const data = await fetchStudentTickets(currentUser.id);
      const list = data || [];
      setTickets(list);

      // Keep active ticket synchronized with latest server state
      setSelectedTicket((prev) => {
        if (!prev) return null;
        return list.find((t) => t.id === prev.id) || prev;
      });

      // Handle ?ticketId=... deep-link from push notification
      if (!deepLinkChecked && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const targetTicketId = params.get('ticketId');
        if (targetTicketId) {
          const match = list.find((t) => t.id === targetTicketId);
          if (match) {
            setSelectedTicket(match);
          }
        }
        setDeepLinkChecked(true);
      }
    } catch (err) {
      console.error('Error fetching student tickets:', err);
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, deepLinkChecked]);

  useEffect(() => {
    loadTickets();

    const handleUpdate = () => {
      loadTickets();
    };

    const interval = setInterval(() => {
      loadTickets();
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
  }, [loadTickets]);

  const handleFormPaste = async (e: React.ClipboardEvent) => {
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
      setFormError(`الحد الأقصى للصور المرفقة هو ${MAX_SUPPORT_IMAGES} صور.`);
      return;
    }
    try {
      const next = [...attachedImages];
      for (const f of files.slice(0, remaining)) {
        const compressed = await compressSupportImage(f);
        if (!next.includes(compressed)) next.push(compressed);
      }
      setAttachedImages(next);
      setFormError(null);
    } catch (err: any) {
      setFormError(err?.message || 'تعذر لصق الصورة');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketType || !subject.trim()) return;
    if (!description.trim() && attachedImages.length === 0) {
      setFormError('يرجى كتابة تفاصيل المشكلة أو إرفاق صورة توضيحية.');
      return;
    }

    setIsSubmitting(true);
    setSuccessMessage(null);
    setFormError(null);

    try {
      const courseObj = enrolledCourses.find((c) => c.id === selectedCourse);

      const newTicket = await createSupportTicket({
        studentId: currentUser.id,
        studentName: currentUser.fullName || 'طالب',
        studentPhone: currentUser.phone || undefined,
        courseId: selectedCourse || undefined,
        courseTitle: courseObj?.title || undefined,
        ticketType,
        subject: subject.trim(),
        description: description.trim() || '📎 صورة مرفقة توضح الاستفسار',
        priority,
        attachments: attachedImages,
      });

      setSuccessMessage('تم إرسال تذكرة الدعم بنجاح! وصل إشعار فوري للإدارة وسيتم الرد عليك قريباً.');
      setTicketType(null);
      setSelectedCourse('');
      setPriority('normal');
      setSubject('');
      setDescription('');
      setAttachedImages([]);

      await loadTickets();
      if (newTicket?.id) {
        setSelectedTicket(newTicket);
      }
      setTimeout(() => setSuccessMessage(null), 6000);
    } catch (err: any) {
      console.error('Error submitting support ticket:', err);
      setFormError(err?.message || 'حدث خطأ أثناء رفع التذكرة، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const studentEduSummary = formatStudentEducationSummary(
    currentUser?.stage,
    currentUser?.grade,
    currentUser?.educationType
  );

  const filteredTickets = tickets.filter((t) => {
    const tType = t.ticketType || t.ticket_type;
    if (historyFilter !== 'all' && tType !== historyFilter) return false;
    if (historySearch.trim()) {
      const q = historySearch.toLowerCase();
      const matchSubj = t.subject?.toLowerCase().includes(q);
      const matchCourse = (t.courseContextLabel || t.courseTitle || '').toLowerCase().includes(q);
      const matchNum = String(t.ticketNumber || t.ticket_number).includes(q);
      if (!matchSubj && !matchCourse && !matchNum) return false;
    }
    return true;
  });

  if (selectedTicket) {
    return (
      <div className="h-[calc(100vh-100px)] flex flex-col p-4 md:p-8 max-w-4xl mx-auto">
        <button
          onClick={() => setSelectedTicket(null)}
          className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <ChevronRight className="w-4 h-4" /> العودة لقائمة التذاكر
        </button>
        <div className="flex-1 overflow-hidden">
          <TicketChat ticket={selectedTicket} currentUser={currentUser} />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-7">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white mb-2 flex items-center gap-2">
            مركز الدعم الفني والأكاديمي <HelpCircle className="w-6 h-6 text-emerald-500" />
          </h1>
          <p className="text-slate-500 dark:text-slate-400 font-medium text-sm md:text-base">
            تواصل مباشرة مع مستر محمد رضوان وفريق المساعدين بالرسائل والصور التوضيحية.
          </p>
        </div>
      </div>

      {/* Student & Course Identity Binding Summary Card */}
      <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-black">
              <User className="w-5 h-5" />
            </div>
            <div>
              <div className="font-black text-sm text-slate-900 dark:text-white">
                {currentUser?.fullName || 'طالب المنصة'}
              </div>
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                <GraduationCap className="w-3.5 h-3.5 text-emerald-500" />
                <span>{studentEduSummary || 'طالب مسجل بالمنصة'}</span>
              </div>
            </div>
          </div>

          {enrolledCourses.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                الكورسات المسجل بها:
              </span>
              {enrolledCourses.map((c) => (
                <span
                  key={c.id}
                  className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold"
                >
                  {c.title}
                </span>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 text-xs font-black">
                مسجل في المنصة (غير مشترك في كورس حالياً)
              </span>
              <Link
                href="/student/courses"
                className="px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
              >
                استعراض الكورسات
              </Link>
            </div>
          )}
        </div>
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-2.5">
          {enrolledCourses.length > 0
            ? 'يتم ربط أي تذكرة دعم تفتحها ببياناتك والكورس المختار تلقائياً مع دعم إرفاق لقطات الشاشة والصور.'
            : 'يمكنك فتح تذكرة دعم فني أو استفسار عام في أي وقت حتى بدون اشتراك في كورس، وسيظهر حسابك للإدارة كطالب مسجل بالمنصة.'}
        </p>
      </div>

      {successMessage && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 text-emerald-900 dark:text-emerald-200 flex items-center gap-3 font-bold text-sm"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <span>{successMessage}</span>
        </motion.div>
      )}

      {/* Ticket Type Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => {
            setTicketType('academic');
            setFormError(null);
          }}
          className={`
            p-6 rounded-3xl border-2 transition-all flex flex-col items-center text-center gap-4
            ${
              ticketType === 'academic'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 shadow-md'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-300 dark:hover:border-emerald-500/50'
            }
          `}
        >
          <div
            className={`w-16 h-16 rounded-full flex items-center justify-center ${
              ticketType === 'academic'
                ? 'bg-emerald-500 text-white'
                : 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-500'
            }`}
          >
            <BookOpen className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white mb-1">دعم أكاديمي</h3>
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              أسئلة في المنهج والقواعد، تصوير سؤال أو جملة لطلب شرحها، أو استفسار عن واجب/امتحان.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setTicketType('technical');
            setFormError(null);
          }}
          className={`
            p-6 rounded-3xl border-2 transition-all flex flex-col items-center text-center gap-4
            ${
              ticketType === 'technical'
                ? 'border-rose-500 bg-rose-50 dark:bg-rose-500/10 shadow-md'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-rose-300 dark:hover:border-rose-500/50'
            }
          `}
        >
          <div
            className={`w-16 h-16 rounded-full flex items-center justify-center ${
              ticketType === 'technical'
                ? 'bg-rose-500 text-white'
                : 'bg-rose-100 dark:bg-rose-900/30 text-rose-500'
            }`}
          >
            <Wrench className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white mb-1">دعم فني</h3>
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              مشكلة في تشغيل الفيديو، أكواد التفعيل، محاولات الامتحان، أو إرسال لقطة شاشة لأي عطل.
            </p>
          </div>
        </button>
      </div>

      {/* Ticket Creation Form */}
      <AnimatePresence mode="wait">
        {ticketType && (
          <motion.form
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            onSubmit={handleSubmit}
            onPaste={handleFormPaste}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <AlertCircle
                  className={`w-5 h-5 ${
                    ticketType === 'academic' ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                />
                <h3 className="font-black text-lg text-slate-900 dark:text-white">
                  تفاصيل تذكرة الـ {ticketType === 'academic' ? 'دعم الأكاديمي' : 'دعم الفني'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTicketType(null)}
                className="text-xs font-bold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                إلغاء
              </button>
            </div>

            {formError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                  ربط بكورس محدد
                </label>
                {enrolledCourses.length > 0 ? (
                  <select
                    value={selectedCourse}
                    onChange={(e) => setSelectedCourse(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                  >
                    <option value="">دعم عام للمنصة (غير محدد بكورس)</option>
                    {enrolledCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl px-4 py-3 text-xs font-black text-amber-800 dark:text-amber-300">
                    مسجل في المنصة (غير مشترك في كورس)
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                  أولوية التذكرة
                </label>
                <select
                  value={priority}
                  onChange={(e: any) => setPriority(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                >
                  <option value="normal">عادي</option>
                  <option value="high">هام</option>
                  <option value="urgent">عاجل جداً</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                عنوان المشكلة أو السؤال <span className="text-rose-500">*</span>
              </label>
              <input
                required
                type="text"
                placeholder="مثال: استفسار عن قاعدة Past Simple أو مشكلة في تشغيل الدرس الثاني"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                التفاصيل والوصف {attachedImages.length === 0 && <span className="text-rose-500">*</span>}
              </label>
              <textarea
                rows={4}
                placeholder="اشرح المشكلة أو السؤال بالتفصيل (ويمكنك إرفاق صور أو لصق لقطة شاشة بالأسفل)..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                إرفاق صور أو لقطات شاشة (اختياري - حتى 3 صور)
              </label>
              <SupportImagePicker
                images={attachedImages}
                onChange={setAttachedImages}
                disabled={isSubmitting}
                accent={ticketType === 'academic' ? 'emerald' : 'rose'}
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={isSubmitting}
                className={`
                  px-8 py-3.5 rounded-xl font-black text-white flex items-center gap-2 transition-all shadow-lg
                  ${
                    ticketType === 'academic'
                      ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
                      : 'bg-rose-600 hover:bg-rose-700 shadow-rose-500/20'
                  }
                  ${isSubmitting ? 'opacity-70 cursor-not-allowed' : ''}
                `}
              >
                {isSubmitting ? (
                  <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                ) : (
                  <Send className="w-5 h-5 rtl:-scale-x-100" />
                )}
                إرسال التذكرة الآن
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Ticket History */}
      <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-500" />
            تذاكر الدعم السابقة ({filteredTickets.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="بحث في التذاكر..."
                className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pr-8 pl-3 py-1.5 text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex items-center gap-1 bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-black">
              {(['all', 'academic', 'technical'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setHistoryFilter(tab)}
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    historyFilter === tab
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab === 'all' ? 'الكل' : tab === 'academic' ? 'أكاديمي' : 'فني'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-8 text-sm font-medium text-slate-500 animate-pulse">
            جاري التحميل...
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">
              لا توجد تذاكر دعم مطابقة حتى الآن.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTickets.map((ticket) => {
              const tType = ticket.ticketType || ticket.ticket_type;
              return (
                <div
                  key={ticket.id}
                  onClick={() => setSelectedTicket(ticket)}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:border-emerald-400 dark:hover:border-emerald-500 transition-colors shadow-sm"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          tType === 'academic'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        {tType === 'academic' ? 'أكاديمي' : 'فني'}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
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
                          ? 'مفتوحة (بانتظار الرد)'
                          : ticket.status === 'in_progress'
                          ? 'قيد المعالجة'
                          : ticket.status === 'resolved'
                          ? 'تم الحل'
                          : 'مغلقة'}
                      </span>
                      {ticket.hasAttachments && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                          <ImageIcon className="w-3 h-3" />
                          مرفق صورة
                        </span>
                      )}
                      <span className="text-xs text-slate-400 font-mono">
                        #{ticket.ticketNumber || ticket.ticket_number}
                      </span>
                    </div>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {ticket.subject}
                    </h4>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 line-clamp-1">
                      {ticket.courseContextLabel ||
                        ticket.courseTitle ||
                        ticket.course?.title ||
                        'مسجل في المنصة (غير مشترك في كورس)'}
                    </p>
                  </div>
                  <div className="text-left md:text-right text-xs font-bold text-slate-400 shrink-0">
                    {new Date(
                      ticket.updatedAt || ticket.createdAt || ticket.created_at || Date.now()
                    ).toLocaleDateString('ar-EG', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
