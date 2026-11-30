'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { parseSupportAttachments } from '@/lib/supportAttachments';

interface SupportAttachmentViewerProps {
  attachmentUrl?: string | null;
  attachments?: string[];
  compact?: boolean;
}

export default function SupportAttachmentViewer({
  attachmentUrl,
  attachments,
  compact = false,
}: SupportAttachmentViewerProps) {
  const images =
    attachments && attachments.length > 0
      ? attachments
      : parseSupportAttachments(attachmentUrl);

  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!lightboxSrc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxSrc(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxSrc]);

  if (!images || images.length === 0) return null;

  const openImage = (src: string) => {
    setZoom(1);
    setLightboxSrc(src);
  };

  const handleDownload = (src: string) => {
    try {
      const a = document.createElement('a');
      a.href = src;
      a.download = `support-attachment-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {}
  };

  return (
    <>
      <div
        className={`mt-2 grid gap-2 ${
          images.length === 1
            ? 'grid-cols-1 max-w-[260px]'
            : images.length === 2
            ? 'grid-cols-2 max-w-[340px]'
            : 'grid-cols-3 max-w-[380px]'
        }`}
      >
        {images.map((src, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => openImage(src)}
            className={`group relative overflow-hidden rounded-xl border border-black/10 dark:border-white/15 bg-black/5 dark:bg-black/30 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
              compact ? 'h-24' : images.length === 1 ? 'max-h-56' : 'h-28'
            }`}
            title="اضغط لتكبير الصورة"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={`صورة مرفقة ${idx + 1}`}
              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
            <span className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/35 transition-colors flex items-center justify-center">
              <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/80 text-white text-[10px] font-bold">
                <Maximize2 className="w-3 h-3" />
                تكبير
              </span>
            </span>
          </button>
        ))}
      </div>

      {lightboxSrc &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-4"
            onClick={() => setLightboxSrc(null)}
            style={{ direction: 'rtl' }}
          >
            <div
              className="flex items-center gap-2 mb-4 px-3 py-2 rounded-2xl bg-slate-900/90 border border-white/15 text-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.75, Number((z + 0.25).toFixed(2))))}
                className="p-2 rounded-xl hover:bg-white/10 transition-colors"
                title="تكبير"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono font-bold px-1.5 min-w-[46px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="p-2 rounded-xl hover:bg-white/10 transition-colors"
                title="تصغير"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <div className="w-px h-5 bg-white/15 mx-1" />
              <button
                type="button"
                onClick={() => handleDownload(lightboxSrc)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>حفظ</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxSrc(null)}
                className="p-2 rounded-xl hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 transition-colors"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className="max-w-[92vw] max-h-[82vh] overflow-auto flex items-center justify-center rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxSrc}
                alt="معاينة الصورة المرفقة"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="max-w-full max-h-[80vh] object-contain rounded-2xl shadow-2xl transition-transform duration-150"
              />
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
