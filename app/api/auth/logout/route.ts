import { NextRequest, NextResponse } from 'next/server';
import { verifySameOriginRequest } from '@/lib/serverAuth';
import { MASTER_COOKIE_NAME, SESSION_COOKIE_NAME } from '@/lib/sessionCrypto';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COOKIES_TO_CLEAR = [
  SESSION_COOKIE_NAME,
  MASTER_COOKIE_NAME,
  'mr_radwan_role',
  'mr_radwan_user',
  'mr_device_student_binding',
  'mr_student_id',
  'mr_student_email',
  'mr_student_phone',
];

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ success: false, error: 'Forbidden origin' }, { status: 403 });
  }

  const res = NextResponse.json(
    { success: true },
    {
      headers: {
        'Cache-Control': 'no-store, must-revalidate',
      },
    }
  );

  const proto = (req.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const isHttps = proto === 'https' || req.url.startsWith('https://');
  const expires = 'Thu, 01 Jan 1970 00:00:00 GMT';

  for (const name of COOKIES_TO_CLEAR) {
    const isHttpOnly = name === SESSION_COOKIE_NAME || name === MASTER_COOKIE_NAME;
    const httpOnlyAttr = isHttpOnly ? '; HttpOnly' : '';

    // Clear legacy unpartitioned variants
    res.headers.append('Set-Cookie', `${name}=; Path=/; Max-Age=0; Expires=${expires}; SameSite=Lax${httpOnlyAttr}`);
    if (isHttps) {
      res.headers.append('Set-Cookie', `${name}=; Path=/; Max-Age=0; Expires=${expires}; SameSite=None; Secure${httpOnlyAttr}`);
      res.headers.append('Set-Cookie', `${name}=; Path=/; Max-Age=0; Expires=${expires}; SameSite=None; Secure; Partitioned${httpOnlyAttr}`);
    }
  }

  return res;
}
