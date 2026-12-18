import { NextResponse, type NextRequest } from 'next/server';
import { getSessionUser, SESSION_COOKIE, type SessionUser } from './auth';

// Container chỉ mở cổng trên 127.0.0.1 nên mọi request đều qua reverse proxy;
// IP cuối trong X-Forwarded-For là IP do chính proxy ghi, client không giả được.
export function clientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for');
  return xff?.split(',').at(-1)?.trim() || 'unknown';
}

export function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  return !!origin && origin === process.env.APP_ORIGIN;
}

export function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: process.env.APP_ORIGIN?.startsWith('https://') ?? true,
    sameSite: 'strict' as const,
    path: '/',
    expires,
  };
}

export const fail = (status: number, message: string) => NextResponse.json({ message }, { status });

/** Kiểm Origin (chống CSRF) + phiên; trả response lỗi nếu không qua. */
export function guard(req: NextRequest): SessionUser | NextResponse {
  if (req.method !== 'GET' && !isSameOrigin(req)) return fail(403, 'Yêu cầu không hợp lệ');
  return getSessionUser(req.cookies.get(SESSION_COOKIE)?.value) ?? fail(401, 'Phiên đăng nhập đã hết hạn');
}

/** Chặn body quá lớn trước khi `formData()` đọc hết vào bộ nhớ. */
export function bodyTooLarge(req: NextRequest, maxBytes: number): boolean {
  const len = Number(req.headers.get('content-length'));
  return !len || len > maxBytes;
}
