import { NextResponse, type NextRequest } from 'next/server';
import { hit } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { isPdf, MAX_PDF_BYTES, parseRect, type SignatureImageType } from '@/lib/file-check';
import { bodyTooLarge, fail, guard } from '@/lib/http';
import { stampSignature } from '@/lib/pdf-sign';

const SIGN_LIMIT_PER_MINUTE = Number(process.env.SIGN_LIMIT_PER_MINUTE) || 20;

export async function POST(req: NextRequest) {
  const user = guard(req);
  if (user instanceof NextResponse) return user;
  // Ký PDF tốn CPU — chặn spam theo tài khoản.
  if (!hit(`sign:${user.id}`, SIGN_LIMIT_PER_MINUTE, 60_000)) {
    return fail(429, 'Bạn đã thao tác quá nhiều lần. Vui lòng đợi khoảng 1 phút rồi thử lại.');
  }
  if (bodyTooLarge(req, MAX_PDF_BYTES + 64 * 1024)) return fail(413, 'File PDF tối đa 10 MB');

  const form = await req.formData().catch(() => null);
  const file = form?.get('pdf');
  const rect = parseRect(String(form?.get('rect') ?? ''));
  if (!(file instanceof File)) return fail(400, 'Chưa chọn file PDF');
  if (file.size > MAX_PDF_BYTES) return fail(413, 'File PDF tối đa 10 MB');
  if (!rect) return fail(400, 'Vùng ký không hợp lệ');
  const pdf = Buffer.from(await file.arrayBuffer());
  if (!isPdf(pdf)) return fail(400, 'File không phải PDF');

  const sig = getDb().prepare('SELECT signature, signature_type FROM users WHERE id = ?').get(user.id) as
    | { signature: Uint8Array | null; signature_type: SignatureImageType | null }
    | undefined;
  if (!sig?.signature || !sig.signature_type) return fail(400, 'Bạn chưa tải ảnh chữ ký');

  let signed: Buffer;
  try {
    signed = await stampSignature(pdf, { bytes: Buffer.from(sig.signature), type: sig.signature_type }, rect);
  } catch {
    // PDF hỏng / có mật khẩu / trang ngoài phạm vi — không trả chi tiết lỗi nội bộ.
    return fail(400, 'Không ký được file này (file hỏng, có mật khẩu hoặc trang ký không hợp lệ)');
  }
  console.log(JSON.stringify({ event: 'sign', username: user.username, bytes: pdf.length, at: new Date() }));
  return new NextResponse(new Uint8Array(signed), {
    headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store' },
  });
}
