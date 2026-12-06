import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/sessionCrypto';

export async function middleware(req: NextRequest) {
  try {
    const { pathname, search } = req.nextUrl;

    const isTeacherRoute = pathname.startsWith('/teacher');
    const isAssistantRoute = pathname.startsWith('/assistant');
    const isStudentRoute = pathname.startsWith('/student');
    const isWatchRoute = pathname.startsWith('/watch');

    if (!isTeacherRoute && !isAssistantRoute && !isStudentRoute && !isWatchRoute) {
      return NextResponse.next();
    }

    const tokens = req.cookies.getAll(SESSION_COOKIE_NAME).map((c) => c.value).filter(Boolean);
    let session = null;
    for (const t of tokens) {
      const candidate = await verifySessionToken(t);
      if (candidate && (!session || (candidate.iat || 0) >= (session.iat || 0))) {
        session = candidate;
      }
    }

    if (!session) {
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('redirect', `${pathname}${search || ''}`);
      return NextResponse.redirect(loginUrl);
    }

    const role = session.role;

    if (isTeacherRoute && role !== 'teacher' && role !== 'super_admin') {
      if (role === 'assistant') {
        return NextResponse.redirect(new URL('/assistant', req.url));
      }
      return NextResponse.redirect(new URL('/student', req.url));
    }

    if (isAssistantRoute && role !== 'assistant' && role !== 'teacher' && role !== 'super_admin') {
      return NextResponse.redirect(new URL('/student', req.url));
    }

    if (isStudentRoute && role !== 'student' && role !== 'teacher' && role !== 'super_admin') {
      return NextResponse.redirect(new URL('/assistant', req.url));
    }

    return NextResponse.next();
  } catch {
    try {
      const loginUrl = new URL('/login', req.url);
      return NextResponse.redirect(loginUrl);
    } catch {
      return NextResponse.next();
    }
  }
}

export const config = {
  matcher: ['/teacher/:path*', '/assistant/:path*', '/student/:path*', '/watch/:path*'],
};
