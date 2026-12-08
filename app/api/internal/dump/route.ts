import { NextRequest } from 'next/server';
import { GET as trapGet, POST as trapPost } from '@/app/api/security/trap/route';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  return trapGet(req);
}
export async function POST(req: NextRequest) {
  return trapPost(req);
}
