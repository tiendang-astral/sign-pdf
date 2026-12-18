import type { SignatureRect } from './pdf-sign';

export type SignatureImageType = 'image/png' | 'image/jpeg';

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);

// Client tự khai mimetype nên phải dựa vào byte đầu file. Spec PDF cho phép `%PDF-` trong 1024 byte đầu.
export function isPdf(buf: Buffer): boolean {
  return buf.subarray(0, 1024).includes('%PDF-');
}

export function detectImageType(buf: Buffer): SignatureImageType | null {
  if (buf.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) return 'image/png';
  if (buf.subarray(0, JPEG_MAGIC.length).equals(JPEG_MAGIC)) return 'image/jpeg';
  return null;
}

const inUnit = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;

export function parseRect(raw: string): SignatureRect | null {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  const { page, xPct, yPct, wPct, hPct } = v;
  if (!Number.isInteger(page) || (page as number) < 1) return null;
  if (![xPct, yPct, wPct, hPct].every(inUnit)) return null;
  const r = { page: page as number, xPct: xPct as number, yPct: yPct as number, wPct: wPct as number, hPct: hPct as number };
  if (r.wPct <= 0 || r.hPct <= 0 || r.xPct + r.wPct > 1.0001 || r.yPct + r.hPct > 1.0001) return null;
  return r;
}
