import { NextResponse, type NextRequest } from 'next/server';
import { PDFDocument } from 'pdf-lib';
import { getDb } from '@/lib/db';
import { detectImageType, MAX_IMAGE_BYTES } from '@/lib/file-check';
import { bodyTooLarge, fail, guard } from '@/lib/http';

export async function GET(req: NextRequest) {
  const user = guard(req);
  if (user instanceof NextResponse) return user;
  const row = getDb().prepare('SELECT signature, signature_type FROM users WHERE id = ?').get(user.id) as
    | { signature: Uint8Array | null; signature_type: string | null }
    | undefined;
  if (!row?.signature || !row.signature_type) return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(row.signature), {
    headers: { 'Content-Type': row.signature_type, 'Cache-Control': 'private, no-store' },
  });
}

export async function PUT(req: NextRequest) {
  const user = guard(req);
  if (user instanceof NextResponse) return user;
  if (bodyTooLarge(req, MAX_IMAGE_BYTES + 64 * 1024)) return fail(413, 'Ảnh chữ ký tối đa 2 MB');

  const file = (await req.formData().catch(() => null))?.get('signature');
  if (!(file instanceof File)) return fail(400, 'Chưa chọn ảnh chữ ký');
  if (file.size > MAX_IMAGE_BYTES) return fail(413, 'Ảnh chữ ký tối đa 2 MB');
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) return fail(400, 'Ảnh chữ ký phải là PNG hoặc JPG');
  // Thử nhúng ngay để ảnh hỏng bị chặn ở đây thay vì lúc ký.
  try {
    const doc = await PDFDocument.create();
    await (type === 'image/png' ? doc.embedPng(bytes) : doc.embedJpg(bytes));
  } catch {
    return fail(400, 'Ảnh chữ ký bị lỗi, vui lòng chọn ảnh khác');
  }

  getDb()
    .prepare('UPDATE users SET signature = ?, signature_type = ?, updated_at = ? WHERE id = ?')
    .run(bytes, type, Date.now(), user.id);
  return NextResponse.json({ ok: true });
}
