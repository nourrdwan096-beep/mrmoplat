import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import { getServerSession } from '@/lib/serverAuth';
import { verifyDocumentAccessToken } from '@/lib/sessionCrypto';
import { checkAndConsumeRateLimit, isValidUuid } from '@/lib/securityGuard';
import {
  checkStudentDocumentAccessServer,
  hasCourseContentAccessServer,
  isSafeDocumentTargetUrl,
} from '@/lib/contentAccessServer';
import { resolveDocumentUrls } from '@/lib/storageService';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get('token') || '';
    const format = searchParams.get('format') || '';
    const wantDownload = searchParams.get('download') === '1';

    if (!token) {
      return NextResponse.json({ success: false, error: 'رابط الوصول إلى الملف مفقود' }, { status: 401 });
    }

    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'يجب تسجيل الدخول أولاً للوصول إلى الملفات' }, { status: 401 });
    }

    const payload = await verifyDocumentAccessToken(token);
    if (!payload) {
      return NextResponse.json({ success: false, error: 'انتهت صلاحية رابط الوصول أو التوقيع غير صالح' }, { status: 401 });
    }

    if (!session.isStaff && payload.userId !== session.id) {
      return NextResponse.json({ success: false, error: 'هذا الرابط مخصص لحساب طالب آخر' }, { status: 403 });
    }

    if (!isValidUuid(payload.itemId) || !isValidUuid(payload.courseId)) {
      return NextResponse.json({ success: false, error: 'بيانات الملف غير صالحة' }, { status: 400 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'doc_access',
      identifier: session.id,
      maxAttempts: 40,
      windowMs: 5 * 60 * 1000,
      blockDurationMs: 5 * 60 * 1000,
      persistToAudit: true,
      alertOnBlock: true,
      alertTitle: 'محاولات سحب متكررة للملازم والملفات التعليمية',
      actorId: session.id,
      actorName: session.fullName,
      actorRole: session.role,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `تم رصد طلبات متكررة سريعة للوصول إلى الملفات. يرجى الانتظار ${rl.retryAfterSeconds} ثانية.`,
        },
        { status: 429 }
      );
    }

    const { data: itemRow, error } = await supabaseAdmin
      .from('unit_items')
      .select('id, course_id, unit_id, title, item_type, start_date, end_date, is_prerequisite_required, pdf_attachment_url')
      .eq('id', payload.itemId)
      .maybeSingle();

    if (error || !itemRow || itemRow.course_id !== payload.courseId) {
      return NextResponse.json({ success: false, error: 'تعذر العثور على الملف المطلوب' }, { status: 404 });
    }

    if (!session.isStaff) {
      const hasAccess = await hasCourseContentAccessServer(session, itemRow.course_id);
      if (!hasAccess) {
        return NextResponse.json({ success: false, error: 'غير مصرح لك بالوصول إلى ملفات هذا الكورس' }, { status: 403 });
      }

      const itemAccess = await checkStudentDocumentAccessServer(session.id, itemRow);
      if (!itemAccess.isAccessible) {
        return NextResponse.json(
          { success: false, error: itemAccess.reason || 'هذا الملف مقفول حتى اجتياز المحتوى السابق' },
          { status: 403 }
        );
      }
    }

    const rawUrl = String(itemRow.pdf_attachment_url || '').trim();
    if (!rawUrl || !isSafeDocumentTargetUrl(rawUrl)) {
      return NextResponse.json({ success: false, error: 'لا يوجد رابط ملف صالح لهذا الدرس' }, { status: 404 });
    }

    const resolved = resolveDocumentUrls(rawUrl);

    if (format === 'json') {
      return NextResponse.json(
        {
          success: true,
          rawUrl: resolved.safeUrl,
          ...resolved,
        },
        {
          headers: {
            'Cache-Control': 'private, no-store, max-age=0',
          },
        }
      );
    }

    const SAFE_INLINE_DATA_MIMES = new Set([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
    ]);

    // Handle inline data URI cleanly instead of invalid HTTP 302 data: redirect
    if (rawUrl.startsWith('data:')) {
      const match = rawUrl.match(/^data:([^;]+);base64,(.+)$/i);
      if (match) {
        const mime = match[1].trim().toLowerCase();
        const buf = Buffer.from(match[2], 'base64');
        const extMap: Record<string, string> = {
          'application/pdf': 'pdf',
          'image/png': 'png',
          'image/jpeg': 'jpg',
          'image/jpg': 'jpg',
          'image/webp': 'webp',
        };
        const ext = extMap[mime] || 'bin';
        const isSafeInline = SAFE_INLINE_DATA_MIMES.has(mime);
        const disposition = wantDownload || !isSafeInline ? 'attachment' : 'inline';
        const safeName = (itemRow.title || 'document').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
        return new NextResponse(buf, {
          status: 200,
          headers: {
            'Content-Type': isSafeInline ? mime : 'application/octet-stream',
            'Content-Disposition': `${disposition}; filename="${encodeURIComponent(safeName)}.${ext}"`,
            'Cache-Control': 'private, no-store, max-age=0',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox",
          },
        });
      }
    }

    const targetRedirect = wantDownload && resolved.downloadUrl ? resolved.downloadUrl : resolved.safeUrl;
    if (!isSafeDocumentTargetUrl(targetRedirect)) {
      return NextResponse.json({ success: false, error: 'وجهة الملف غير آمنة' }, { status: 400 });
    }
    const redirectUrl = targetRedirect.startsWith('/') ? new URL(targetRedirect, req.url).toString() : targetRedirect;

    const res = NextResponse.redirect(redirectUrl, { status: 302 });
    res.headers.set('Cache-Control', 'private, no-store, max-age=0');
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  } catch (err: any) {
    console.error('API /api/documents/access error:', err);
    return NextResponse.json({ success: false, error: 'تعذر التحقق من صلاحية الوصول للملف' }, { status: 500 });
  }
}
