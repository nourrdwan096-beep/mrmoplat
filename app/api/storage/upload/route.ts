import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import { requireStaffSession, verifySameOriginRequest } from '@/lib/serverAuth';
import { checkAndConsumeRateLimit } from '@/lib/securityGuard';
import { secureRandomHex } from '@/lib/cryptoRandom';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);
const ALLOWED_EXTENSIONS = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif']);
const ALLOWED_FOLDERS = new Set(['course_materials', 'announcements', 'courses', 'questions', 'attachments']);

function verifyMagicBytes(bytes: Uint8Array, ext: string): boolean {
  if (bytes.length < 4) return false;
  if (ext === 'pdf') {
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
  }
  if (ext === 'png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (ext === 'gif') {
    return bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38;
  }
  if (ext === 'webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }

    const staff = await requireStaffSession();
    if (!staff) {
      return NextResponse.json({ success: false, error: 'غير مصرح برفع الملفات' }, { status: 401 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'storage_upload',
      identifier: staff.id,
      maxAttempts: 30,
      windowMs: 10 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: 'تم تجاوز الحد المسموح لرفع الملفات مؤقتاً.' },
        { status: 429 }
      );
    }

    const formData = await req.formData();
    const fileEntry = formData.get('file');
    const rawFolder = String(formData.get('folder') || 'course_materials').trim();
    const folder = ALLOWED_FOLDERS.has(rawFolder) ? rawFolder : 'course_materials';

    if (!(fileEntry instanceof File)) {
      return NextResponse.json({ success: false, error: 'لم يتم إرفاق ملف صالح' }, { status: 400 });
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { success: false, error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (20 ميجابايت)' },
        { status: 400 }
      );
    }

    const rawName = fileEntry.name || 'document.pdf';
    const rawExt = rawName.includes('.') ? rawName.split('.').pop()?.toLowerCase() || '' : '';
    const mime = (fileEntry.type || '').toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(rawExt) || (mime && !ALLOWED_MIME_TYPES.has(mime))) {
      return NextResponse.json(
        { success: false, error: 'نوع الملف غير مسموح. يُسمح فقط بملفات PDF والصور المعتمدة.' },
        { status: 400 }
      );
    }

    const arrayBuf = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    if (!verifyMagicBytes(new Uint8Array(buffer.subarray(0, 16)), rawExt)) {
      return NextResponse.json(
        { success: false, error: 'محتوى الملف لا يطابق الصيغة المعلنة.' },
        { status: 400 }
      );
    }

    const filePath = `${folder}/${Date.now()}_${secureRandomHex(12)}.${rawExt}`;
    const contentType = mime || (rawExt === 'pdf' ? 'application/pdf' : `image/${rawExt === 'jpg' ? 'jpeg' : rawExt}`);

    for (const bucket of ['course_materials', 'attachments']) {
      const { data, error } = await supabaseAdmin.storage
        .from(bucket)
        .upload(filePath, buffer, {
          contentType,
          cacheControl: '3600',
          upsert: false,
        });

      if (!error && data) {
        const { data: publicUrlData } = supabaseAdmin.storage.from(bucket).getPublicUrl(filePath);
        return NextResponse.json({
          success: true,
          url: publicUrlData.publicUrl,
          fileName: rawName,
          fileSize: fileEntry.size,
          bucket,
        });
      }
    }

    return NextResponse.json(
      { success: false, error: 'تعذر رفع الملف إلى وحدة التخزين السحابية.' },
      { status: 500 }
    );
  } catch (err: any) {
    console.error('API /api/storage/upload error:', err);
    return NextResponse.json({ success: false, error: 'حدث خطأ أثناء رفع الملف.' }, { status: 500 });
  }
}
