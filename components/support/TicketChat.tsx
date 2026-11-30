'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  User,
  ShieldCheck,
  BookOpen,
  AlertCircle,
  GraduationCap,
} from 'lucide-react';
import {
  getTicketMessages,
  addTicketMessage,
  TicketMessage,
  SupportTicketData,
} from '@/lib/supportService';
import { MAX_SUPPORT_IMAGES } from '@/lib/supportAttachments';
import { compressSupportImage } from '@/lib/supportImageClient';
import SupportAttachmentViewer from './SupportAttachmentViewer';
import SupportImagePicker from './SupportImagePicker';

interface TicketChatProps {
  ticket: SupportTicketData;
  currentUser: any;
  onMessageSent?: (msg: TicketMessage) => void;
}

export default function TicketChat({ ticket, currentUser, onMessageSent }: TicketChatProps) {
  const [messages, setMessages] = useState<TicketMessage[]>(ticket.messages || []);
  const [newMessage, setNewMessage] = useState('');
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchMessages = async () => {
    if (!ticket?.id) return;
    try {
      const data = await getTicketMessages(ticket.id);
      setMessages(data || []);
    } catch (err) {
      console.error('Error fetching ticket messages:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMessages();

    const handleUpdate = () => {
      fetchMessages();
    };

    const interval = setInterval(() => {
      fetchMessages();
    }, 4000);

    window.addEventListener('mr_radwan_support_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('focus', handleUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener('mr_radwan_support_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (imageFiles.length === 0) return;
    e.preventDefault();
    setErrorMsg(null);
    const remaining = MAX_SUPPORT_IMAGES - attachedImages.length;
    if (remaining <= 0) {
      setErrorMsg(`الحد الأقصى ${MAX_SUPPORT_IMAGES} صور في الرسالة الواحدة.`);
      return;
    }
    try {
      const next = [...attachedImages];
      for (const file of imageFiles.slice(0, remaining)) {
        const compressed = await compressSupportImage(file);
        if (!next.includes(compressed)) next.push(compressed);
      }
      setAttachedImages(next);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر لصق الصورة');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!newMessage.trim() && attachedImages.length === 0) || sending) return;

    setSending(true);
    setErrorMsg(null);
    const content = newMessage.trim();
    const imagesSnapshot = [...attachedImages];

    try {
      const senderRole =
        currentUser?.role === 'super_admin' || currentUser?.role === 'teacher'
          ? 'teacher'
          : currentUser?.role === 'assistant'
          ? 'assistant'
          : 'student';

      const senderName =
        currentUser?.fullName ||
        (senderRole === 'teacher'
          ? 'مستر محمد رضوان'
          : senderRole === 'assistant'
          ? 'فريق المساعدين'
          : 'طالب');

      const msg = await addTicketMessage(
        ticket.id,
        {
          id: currentUser?.id || 'anonymous-user',
          name: senderName,
          role: senderRole,
        },
        content,
        undefined,
        undefined,
        imagesSnapshot
      );

      setMessages((prev) => {
        const exists = prev.some((m) => m.id === msg.id);
        if (exists) return prev;
        return [...prev, msg];
      });

      setNewMessage('');
      setAttachedImages([]);
      if (onMessageSent) onMessageSent(msg);
    } catch (err: any) {
      console.error('Error sending ticket message:', err);
      setErrorMsg(err?.message || 'تعذر إرسال الرسالة، يرجى المحاولة مرة أخرى.');
    } finally {
      setSending(false);
    }
  };

  const formatEgyptTime = (dateStr?: string | null) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      const day = d.toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'short' });
      const date = d.toLocaleDateString('ar-EG', {
        timeZone: 'Africa/Cairo',
        day: 'numeric',
        month: 'short',
      });
      const time = d.toLocaleTimeString('ar-EG', {
        timeZone: 'Africa/Cairo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      return `${day} ${date} • ${time}`;
    } catch {
      return '';
    }
  };

  const courseContextText =
    ticket.courseContextLabel ||
    ticket.course?.title ||
    ticket.courseTitle ||
    'مسجل في المنصة (غير مشترك في كورس)';

  const isAcademic = (ticket.ticketType || ticket.ticket_type) === 'academic';

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400">جاري تحميل المحادثة...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
      {/* Header with explicit Student + Course Context */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono font-black text-slate-400">
              #{ticket.ticketNumber || ticket.ticket_number}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                isAcademic
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
              }`}
            >
              {isAcademic ? 'دعم أكاديمي' : 'دعم فني'}
            </span>
            <h3 className="font-black text-slate-900 dark:text-white text-sm md:text-base truncate">
              {ticket.subject}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
              <User className="w-3.5 h-3.5 text-slate-400" />
              {ticket.studentName || currentUser?.fullName || 'طالب مسجل'}
            </span>
            {ticket.studentEducationSummary && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <GraduationCap className="w-3 h-3" />
                {ticket.studentEducationSummary}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg ${
                ticket.isEnrolledInAnyCourse !== false
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60'
              }`}
            >
              <BookOpen className="w-3 h-3 shrink-0" />
              <span>{courseContextText}</span>
            </span>
          </div>
        </div>

        <div
          className={`px-3 py-1 text-xs font-bold rounded-full flex-shrink-0 self-start sm:self-center ${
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
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="text-center py-12 text-slate-400 text-xs font-bold">
            لا توجد رسائل بعد. يمكنك كتابة استفسارك أو إرفاق صورة بالأسفل.
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.senderId === currentUser?.id || m.sender_id === currentUser?.id;
            const role = m.senderRole || m.sender_role;
            const isStaff =
              role === 'teacher' || role === 'assistant' || role === 'super_admin';
            const msgAttachments = m.attachments || [];
            const hidePlaceholderText =
              msgAttachments.length > 0 && m.message?.trim() === '📎 صورة مرفقة';

            return (
              <div
                key={m.id}
                className={`flex gap-3 max-w-[88%] md:max-w-[78%] ${
                  isMe ? 'mr-auto flex-row-reverse' : 'ml-auto'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 font-bold text-xs ${
                    isStaff
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : isMe
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {isStaff ? <ShieldCheck className="w-4 h-4" /> : <User className="w-4 h-4" />}
                </div>

                <div
                  className={`rounded-2xl p-3.5 space-y-1.5 shadow-sm text-sm ${
                    isStaff
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-slate-900 dark:text-white'
                      : isMe
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[11px] font-bold">
                    <span
                      className={
                        isMe && !isStaff
                          ? 'text-blue-100'
                          : isStaff
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-500 dark:text-slate-300'
                      }
                    >
                      {m.senderName || (isStaff ? 'فريق الدعم' : 'الطالب')}
                    </span>
                    <span
                      className={`text-[10px] ${
                        isMe && !isStaff ? 'text-blue-200' : 'text-slate-400'
                      }`}
                    >
                      {formatEgyptTime(m.createdAt || m.created_at)}
                    </span>
                  </div>

                  {!hidePlaceholderText && m.message && (
                    <p className="whitespace-pre-wrap leading-relaxed font-medium text-xs md:text-sm">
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

      {/* Input Box with Image Upload + Paste Support */}
      <form
        onSubmit={handleSend}
        onPaste={handlePaste}
        className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
      >
        {errorMsg && (
          <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <SupportImagePicker
          images={attachedImages}
          onChange={setAttachedImages}
          disabled={sending}
          compact
          accent="emerald"
        />

        <div className="flex gap-2">
          <textarea
            rows={2}
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend(e as unknown as React.FormEvent);
              }
            }}
            placeholder="اكتب ردك أو استفسارك هنا (ويمكنك لصق صورة Ctrl+V)..."
            className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
          />
          <button
            type="submit"
            disabled={(!newMessage.trim() && attachedImages.length === 0) || sending}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center gap-2 transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 self-end"
          >
            {sending ? (
              <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin"></span>
            ) : (
              <Send className="w-4 h-4 rtl:-scale-x-100" />
            )}
            <span>إرسال</span>
          </button>
        </div>
      </form>
    </div>
  );
}
