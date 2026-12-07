import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseServer';
import {
  requireStaffSession,
  verifySameOriginRequest,
  canAssistantAccessCoursePerm,
  canAssistantAccessAnyCoursePerm,
} from '@/lib/serverAuth';
import { checkAndConsumeRateLimit, isValidUuid } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Unauthorized', codes: [] }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get('courseId');
    const code = searchParams.get('code');

    if (courseId && !isValidUuid(courseId)) {
      return NextResponse.json({ success: false, error: 'Invalid courseId', codes: [] }, { status: 400 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'codes_get',
      identifier: staff.id,
      maxAttempts: 40,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests', codes: [] }, { status: 429 });
    }

    if (!staff.isTeacher && courseId) {
      if (!canAssistantAccessAnyCoursePerm(staff, courseId, ['canGenerateCodes', 'canViewCourseStudents'])) {
        return NextResponse.json({ success: false, error: 'Forbidden', codes: [] }, { status: 403 });
      }
    }

    let query = supabaseAdmin
      .from('course_activation_codes')
      .select('*, courses(id, title, price)')
      .order('created_at', { ascending: false });

    if (courseId) {
      query = query.eq('course_id', courseId);
    } else if (!staff.isTeacher && !staff.assistantMatrix?.canManageAllCourses) {
      const allowed = (staff.assistantMatrix?.assignedCourseIds || []).filter((cid) =>
        canAssistantAccessAnyCoursePerm(staff, cid, ['canGenerateCodes', 'canViewCourseStudents'])
      );
      if (allowed.length === 0) {
        return NextResponse.json({ success: true, codes: [] });
      }
      query = query.in('course_id', allowed);
    }

    if (code) {
      query = query.ilike('code', code.trim());
    }

    const { data, error } = await query;

    if (error) {
      console.warn('API /api/codes GET error:', error.message);
      return NextResponse.json({ success: false, error: error.message, codes: [] }, { status: 500 });
    }

    return NextResponse.json({ success: true, codes: data || [] });
  } catch (err: any) {
    console.warn('API /api/codes GET exception:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Unknown error', codes: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }

    const staff = await requireStaffSession();
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkAndConsumeRateLimit({
      scope: 'codes_post',
      identifier: staff.id,
      maxAttempts: 25,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429 });
    }

    const body = await req.json();
    const { codes } = body;

    if (!codes || !Array.isArray(codes) || codes.length === 0) {
      return NextResponse.json({ success: false, error: 'No codes provided' }, { status: 400 });
    }

    const boundedCodes = codes.slice(0, 200);
    for (const c of boundedCodes) {
      const cid = c.courseId || c.course_id;
      const codeStr = typeof c.code === 'string' ? c.code.trim() : '';
      if (!isValidUuid(cid) || (c.id && !isValidUuid(c.id)) || codeStr.length < 4 || codeStr.length > 64) {
        return NextResponse.json({ success: false, error: 'Invalid UUID or code format in payload' }, { status: 400 });
      }
    }

    if (!staff.isTeacher) {
      for (const c of boundedCodes) {
        const cid = c.courseId || c.course_id;
        if (!cid || !canAssistantAccessCoursePerm(staff, cid, 'canGenerateCodes')) {
          return NextResponse.json(
            { success: false, error: 'غير مصرح للمساعد بإصدار أكواد تفعيل لهذا الكورس' },
            { status: 403 }
          );
        }
      }
    }

    // Insert into Supabase using admin client (bypasses RLS)
    const recordsToInsert = boundedCodes.map((c: any) => ({
      id: c.id || crypto.randomUUID(),
      course_id: c.courseId || c.course_id,
      code: String(c.code).trim().toUpperCase().slice(0, 64),
      batch_name: String(c.batchName || c.batch_name || 'دفعة عامة').slice(0, 150),
      is_used: Boolean(c.isUsed || c.is_used),
      created_by: staff.id,
      created_at: c.createdAt || new Date().toISOString(),
    }));

    const { data, error } = await supabaseAdmin
      .from('course_activation_codes')
      .upsert(recordsToInsert, { onConflict: 'code' })
      .select();

    if (error) {
      console.warn('API /api/codes POST error:', error.message);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.warn('API /api/codes POST exception:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
    }

    const staff = await requireStaffSession();
    if (!staff) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id || !isValidUuid(id)) {
      return NextResponse.json({ success: false, error: 'Valid code id is required' }, { status: 400 });
    }

    if (!staff.isTeacher) {
      const { data: codeRow } = await supabaseAdmin
        .from('course_activation_codes')
        .select('course_id')
        .eq('id', id)
        .maybeSingle();
      if (!codeRow?.course_id || !canAssistantAccessCoursePerm(staff, codeRow.course_id, 'canDeleteCodes')) {
        return NextResponse.json(
          { success: false, error: 'غير مصرح للمساعد بحذف أكواد هذا الكورس' },
          { status: 403 }
        );
      }
    }

    const { error } = await supabaseAdmin
      .from('course_activation_codes')
      .delete()
      .eq('id', id);

    if (error) {
      console.warn('API /api/codes DELETE error:', error.message);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
  }
}
