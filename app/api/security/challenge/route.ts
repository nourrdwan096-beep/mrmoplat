import { NextRequest, NextResponse } from 'next/server';
import { issuePowChallenge } from '@/lib/powServer';
import { checkAndConsumeRateLimit, getClientIpAddress } from '@/lib/securityGuard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const ip = await getClientIpAddress(req);
    const rl = await checkAndConsumeRateLimit({
      scope: 'pow_challenge_ip',
      identifier: ip,
      maxAttempts: 60,
      windowMs: 5 * 60 * 1000,
      req,
    });
    if (!rl.allowed) {
      return NextResponse.json({ success: false, message: 'Too many requests' }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action') || 'auth';
    const challenge = issuePowChallenge(action, 10);

    return NextResponse.json(challenge, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      },
    });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
