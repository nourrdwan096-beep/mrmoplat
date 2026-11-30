'use client';

import { MAX_SINGLE_IMAGE_CHARS } from './supportAttachments';

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

async function loadImageFromFile(file: File | Blob): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressSupportImage(file: File | Blob): Promise<string> {
  if (file.type && !ALLOWED_IMAGE_MIME.has(file.type.toLowerCase())) {
    throw new Error('صيغة الملف غير مدعومة. المسموح: PNG, JPG, WEBP, GIF فقط.');
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error('حجم الصورة الأصلي كبير جداً (الحد الأقصى 15 ميجابايت).');
  }

  const loaded = await loadImageFromFile(file);

  const attemptEncode = (maxDim: number, quality: number, mime: 'image/webp' | 'image/jpeg'): string => {
    const scale = Math.min(1, maxDim / Math.max(loaded.width || 1, loaded.height || 1));
    const targetW = Math.max(1, Math.round((loaded.width || 800) * scale));
    const targetH = Math.max(1, Math.round((loaded.height || 600) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذر معالجة الصورة في المتصفح');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    loaded.draw(ctx, targetW, targetH);
    return canvas.toDataURL(mime, quality);
  };

  const tries: Array<[number, number, 'image/webp' | 'image/jpeg']> = [
    [1360, 0.84, 'image/jpeg'],
    [1080, 0.76, 'image/jpeg'],
    [840, 0.68, 'image/jpeg'],
  ];

  for (const [maxDim, quality, mime] of tries) {
    const encoded = attemptEncode(maxDim, quality, mime);
    if (encoded.length <= MAX_SINGLE_IMAGE_CHARS) {
      return encoded;
    }
  }

  throw new Error('تعذر ضغط الصورة للحد المطلوب، يرجى اختيار صورة أصغر.');
}
