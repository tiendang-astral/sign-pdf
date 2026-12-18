import { NextResponse, type NextRequest } from 'next/server';
import { logout, SESSION_COOKIE } from '@/lib/auth';
import { cookieOptions, fail, isSameOrigin } from '@/lib/http';

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return fail(403, 'Yêu cầu không hợp lệ');
  logout(req.cookies.get(SESSION_COOKIE)?.value);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', cookieOptions(new Date(0)));
  return res;
}
