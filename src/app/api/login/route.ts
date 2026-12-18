import { NextResponse, type NextRequest } from 'next/server';
import { login, SESSION_COOKIE } from '@/lib/auth';
import { clientIp, cookieOptions, fail, isSameOrigin } from '@/lib/http';

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return fail(403, 'Yêu cầu không hợp lệ');
  const body = (await req.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!username || !password || username.length > 64 || password.length > 128) {
    return fail(400, 'Vui lòng nhập tên đăng nhập và mật khẩu');
  }

  const ip = clientIp(req);
  const result = await login(username, password, ip);
  // Lịch sử đăng nhập phục vụ điều tra sự cố; không bao giờ log mật khẩu.
  console.log(JSON.stringify({ event: 'login', username, ip, result: result.ok ? 'ok' : result.status, at: new Date() }));
  if (!result.ok) return fail(result.status, result.message);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, result.token, cookieOptions(result.expires));
  return res;
}
