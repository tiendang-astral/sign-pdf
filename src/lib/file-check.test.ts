import { describe, expect, it } from 'vitest';
import { detectImageType, isPdf, parseRect } from './file-check';

describe('file-check', () => {
  it('nhận diện theo magic bytes, không theo đuôi', () => {
    expect(isPdf(Buffer.from('%PDF-1.7\n'))).toBe(true);
    expect(isPdf(Buffer.from('<html>'))).toBe(false);
    expect(detectImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectImageType(Buffer.from('<svg'))).toBeNull();
  });

  it('parseRect chặn toạ độ ngoài trang / sai kiểu', () => {
    const ok = { page: 1, xPct: 0.1, yPct: 0.1, wPct: 0.3, hPct: 0.1 };
    expect(parseRect(JSON.stringify(ok))).toEqual(ok);
    expect(parseRect(JSON.stringify({ ...ok, xPct: 0.9 }))).toBeNull();
    expect(parseRect(JSON.stringify({ ...ok, page: 0 }))).toBeNull();
    expect(parseRect(JSON.stringify({ ...ok, page: 1.5 }))).toBeNull();
    expect(parseRect(JSON.stringify({ ...ok, hPct: '0.1' }))).toBeNull();
    expect(parseRect('not json')).toBeNull();
    expect(parseRect('null')).toBeNull();
  });
});
