'use client';

import React, { useRef, useState } from 'react';
import { ImagePlus, X, Loader2, AlertCircle } from 'lucide-react';
import { MAX_SUPPORT_IMAGES } from '@/lib/supportAttachments';
import { compressSupportImage } from '@/lib/supportImageClient';

interface SupportImagePickerProps {
  images: string[];
  onChange: (nextImages: string[]) => void;
  disabled?: boolean;
  compact?: boolean;
  accent?: 'emerald' | 'indigo' | 'rose';
}

export default function SupportImagePicker({
  images,
  onChange,
  disabled = false,
  compact = false,
  accent = 'emerald',
}: SupportImagePickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || disabled) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remainingSlots = MAX_SUPPORT_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setErrorMsg(`الحد الأقصى هو ${MAX_SUPPORT_IMAGES} صور في الرسالة الواحدة.`);
      return;
    }

    setErrorMsg(null);
    setProcessing(true);
    try {
      const next = [...images];
      for (const file of files.slice(0, remainingSlots)) {
        const compressed = await compressSupportImage(file);
        if (!next.includes(compressed)) {
          next.push(compressed);
        }
      }
      onChange(next);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تجهيز الصورة');
    } finally {
      setProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemove = (index: number) => {
    onChange(images.filter((_, i) => i !== index));
    setErrorMsg(null);
  };

  const buttonAccent =
    accent === 'indigo'
      ? 'hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400'
      : accent === 'rose'
      ? 'hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400'
      : 'hover:border-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-400';

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="hidden"
        disabled={disabled || processing || images.length >= MAX_SUPPORT_IMAGES}
        onChange={(e) => handleFiles(e.target.files)}
      />

      {images.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {images.map((src, idx) => (
            <div
              key={idx}
              className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-sm group"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`مرفق ${idx + 1}`} className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => handleRemove(idx)}
                disabled={disabled}
                aria-label="حذف الصورة"
                className="absolute top-1 left-1 w-5 h-5 rounded-full bg-slate-900/80 hover:bg-rose-600 text-white flex items-center justify-center transition-colors shadow"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {compact ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled || processing || images.length >= MAX_SUPPORT_IMAGES}
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors disabled:opacity-50 ${buttonAccent}`}
            title="إرفاق صورة أو لصق لقطة شاشة (Ctrl+V)"
          >
            {processing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ImagePlus className="w-4 h-4" />
            )}
            <span>
              {processing
                ? 'جاري الضغط...'
                : images.length > 0
                ? `إضافة صورة (${images.length}/${MAX_SUPPORT_IMAGES})`
                : 'إرفاق صورة'}
            </span>
          </button>
          <span className="text-[10px] font-semibold text-slate-400 hidden sm:inline">
            أو الصق صورة مباشرة (Ctrl+V)
          </span>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled || processing || images.length >= MAX_SUPPORT_IMAGES}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            handleFiles(e.dataTransfer?.files || null);
          }}
          className={`w-full p-4 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 flex flex-col items-center justify-center gap-1.5 transition-all disabled:opacity-50 ${buttonAccent}`}
        >
          {processing ? (
            <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
          ) : (
            <ImagePlus className="w-6 h-6 text-slate-400" />
          )}
          <span className="text-xs font-black">
            {processing
              ? 'جاري ضغط وتجهيز الصورة تلقائياً...'
              : `اضغط لاختيار صور توضيحية أو اسحبها هنا (${images.length}/${MAX_SUPPORT_IMAGES})`}
          </span>
          <span className="text-[11px] text-slate-400 font-semibold">
            يدعم لقطات الشاشة (PNG / JPG / WEBP) واللصق السريع Ctrl+V
          </span>
        </button>
      )}
    </div>
  );
}
