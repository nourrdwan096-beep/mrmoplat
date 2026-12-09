import { NextRequest, NextResponse } from 'next/server';
import {
  DEVICE_BAN_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  verifyDeviceBanToken,
  verifySessionToken,
} from '@/lib/sessionCrypto';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const SCANNER_TRAP_PATHS = [
  '/.env',
  '/.git',
  '/wp-login.php',
  '/wp-admin',
  '/phpmyadmin',
  '/xmlrpc.php',
  '/config.php',
  '/api/v1/admin/export-db',
  '/api/admin/dump',
];

function isScannerTrapPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return SCANNER_TRAP_PATHS.some((p) => lower === p || lower.startsWith(`${p}/`));
}

function hasSuspiciousRequestPath(req: NextRequest): boolean {
  if (req.url.length > 2048 || req.nextUrl.pathname.length > 512) {
    return true;
  }
  const raw = `${req.nextUrl.pathname}${req.nextUrl.search || ''}`;
  const lower = raw.toLowerCase();
  return (
    raw.includes('\0') ||
    lower.includes('%00') ||
    raw.includes('\\') ||
    lower.includes('%5c') ||
    raw.includes('..') ||
    lower.includes('%2e%2e') ||
    lower.includes('%252e')
  );
}

function isApiCrossOriginMutation(req: NextRequest): boolean {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    return false;
  }
  const fetchSite = (req.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return true;
  }
  const origin = (req.headers.get('origin') || '').trim();
  if (origin) {
    if (origin === 'null') return true;
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const allowedHosts = new Set<string>();
      const hostHeader = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (hostHeader) allowedHosts.add(hostHeader);
      if (process.env.APP_URL) {
        try {
          allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
        } catch {}
      }
      if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function applySecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.headers.set('Pragma', 'no-cache');
  res.headers.set('Expires', '0');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  return res;
}

async function resolveSessionFromReq(req: NextRequest) {
  const tokens = req.cookies.getAll(SESSION_COOKIE_NAME).map((c) => c.value).filter(Boolean);
  let session = null;
  for (const t of tokens) {
    const candidate = await verifySessionToken(t);
    if (candidate && (!session || (candidate.iat || 0) >= (session.iat || 0))) {
      session = candidate;
    }
  }
  return session;
}

export async function middleware(req: NextRequest) {
  try {
    const { pathname, search } = req.nextUrl;

    if (isScannerTrapPath(pathname)) {
      const trapUrl = new URL('/api/security/trap', req.url);
      trapUrl.searchParams.set('target', pathname);
      return applySecurityHeaders(NextResponse.rewrite(trapUrl));
    }

    if (hasSuspiciousRequestPath(req)) {
      return applySecurityHeaders(
        NextResponse.json(
          { success: false, message: 'طلب غير صالح.' },
          { status: 400 }
        )
      );
    }

    const session = await resolveSessionFromReq(req);
    const isTeacherUser = Boolean(session && (session.role === 'teacher' || session.role === 'super_admin'));

    // Edge Hardware Ban Cookie Enforcement (NEVER locks out verified Teacher)
    const banToken = req.cookies.get(DEVICE_BAN_COOKIE_NAME)?.value;
    const isBanCookieValid = !isTeacherUser && Boolean(banToken && (await verifyDeviceBanToken(banToken)));

    if (pathname.startsWith('/api/')) {
      if (isApiCrossOriginMutation(req)) {
        return applySecurityHeaders(
          NextResponse.json(
            { success: false, message: 'تم رفض الطلب لأسباب أمنية.' },
            { status: 403 }
          )
        );
      }

      if (
        isBanCookieValid &&
        !pathname.startsWith('/api/security/device-guard') &&
        !pathname.startsWith('/api/auth/logout') &&
        !pathname.startsWith('/api/security/trap')
      ) {
        return applySecurityHeaders(
          NextResponse.json(
            {
              success: false,
              banned: true,
              code: 'DEVICE_BANNED',
              message: 'تم حظر هذا الجهاز نهائياً من دخول المنصة.',
            },
            { status: 403 }
          )
        );
      }

      return applySecurityHeaders(NextResponse.next());
    }

    const isTeacherRoute = pathname.startsWith('/teacher');
    const isAssistantRoute = pathname.startsWith('/assistant');
    const isStudentRoute = pathname.startsWith('/student');
    const isWatchRoute = pathname.startsWith('/watch');

    if (!isTeacherRoute && !isAssistantRoute && !isStudentRoute && !isWatchRoute) {
      return NextResponse.next();
    }

    if (!session) {
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('redirect', `${pathname}${search || ''}`);
      return applySecurityHeaders(NextResponse.redirect(loginUrl));
    }

    const role = session.role;

    if (isTeacherRoute && role !== 'teacher' && role !== 'super_admin') {
      if (role === 'assistant') {
        return applySecurityHeaders(NextResponse.redirect(new URL('/assistant', req.url)));
      }
      return applySecurityHeaders(NextResponse.redirect(new URL('/student', req.url)));
    }

    if (isAssistantRoute && role !== 'assistant' && role !== 'teacher' && role !== 'super_admin') {
      return applySecurityHeaders(NextResponse.redirect(new URL('/student', req.url)));
    }

    if (isStudentRoute && role !== 'student' && role !== 'teacher' && role !== 'super_admin') {
      return applySecurityHeaders(NextResponse.redirect(new URL('/assistant', req.url)));
    }

    return applySecurityHeaders(NextResponse.next());
  } catch {
    try {
      if (req.nextUrl.pathname.startsWith('/api/')) {
        return applySecurityHeaders(
          NextResponse.json({ success: false, message: 'خطأ أمني في معالجة الطلب.' }, { status: 403 })
        );
      }
      const loginUrl = new URL('/login', req.url);
      return applySecurityHeaders(NextResponse.redirect(loginUrl));
    } catch {
      return NextResponse.next();
    }
  }
}

export const config = {
  matcher: [
    '/teacher/:path*',
    '/assistant/:path*',
    '/student/:path*',
    '/watch/:path*',
    '/api/:path*',
    '/.env',
    '/.git/:path*',
    '/wp-login.php',
    '/wp-admin/:path*',
    '/phpmyadmin/:path*',
    '/xmlrpc.php',
    '/config.php',
  ],
};
