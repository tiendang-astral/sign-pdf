import { describe, it, expect } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import {
  computeDrawBox,
  DrawBox,
  stampSignature,
} from './pdf-sign';

// PNG 1x1 trong suốt, hợp lệ, dùng làm ảnh chữ ký giả cho test.
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const A4_WIDTH = 595;
const A4_HEIGHT = 842;

async function createBlankPdf(
  pageCount = 1,
  rotationDegrees?: number,
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    if (rotationDegrees !== undefined) {
      page.setRotation(degrees(rotationDegrees));
    }
  }
  return Buffer.from(await pdfDoc.save());
}

/**
 * Vùng thật sự bị ảnh chiếm trong hệ MediaBox (chưa xoay), suy ra từ (x, y) neo +
 * kích thước + góc xoay CCW mà pdf-lib áp khi drawImage (xoay quanh gốc (x, y)).
 * Dùng để kiểm "hộp vẽ nằm trong biên trang" cho từng góc /Rotate.
 */
function occupiedRegion(box: DrawBox, angle: 0 | 90 | 180 | 270) {
  const { x, y, width, height } = box;
  switch (angle) {
    case 90:
      return { minX: x - height, maxX: x, minY: y, maxY: y + width };
    case 180:
      return { minX: x - width, maxX: x, minY: y - height, maxY: y };
    case 270:
      return { minX: x, maxX: x + height, minY: y - width, maxY: y };
    default:
      return { minX: x, maxX: x + width, minY: y, maxY: y + height };
  }
}

describe('computeDrawBox', () => {
  it('đặt khung nửa dưới trang (yPct 0.5) vào đúng nửa dưới của toạ độ pdf-lib', () => {
    const box = computeDrawBox(A4_WIDTH, A4_HEIGHT, 100, 100, {
      page: 1,
      xPct: 0,
      yPct: 0.5,
      wPct: 1,
      hPct: 0.5,
    });

    expect(box.y).toBeLessThan(A4_HEIGHT / 2);
    expect(box.y).toBeGreaterThanOrEqual(0);
  });

  it('khung sát mép trên (yPct 0) cho ảnh nằm ở nửa trên trang', () => {
    const box = computeDrawBox(A4_WIDTH, A4_HEIGHT, 100, 100, {
      page: 1,
      xPct: 0,
      yPct: 0,
      wPct: 1,
      hPct: 0.1,
    });

    expect(box.y + box.height).toBeCloseTo(A4_HEIGHT, 0);
    expect(box.y).toBeGreaterThan(A4_HEIGHT / 2);
  });

  it('ảnh vuông vào khung chữ nhật rộng: giữ tỉ lệ và canh giữa theo chiều rộng', () => {
    const boxW = 0.5 * A4_WIDTH;
    const box = computeDrawBox(A4_WIDTH, A4_HEIGHT, 100, 100, {
      page: 1,
      xPct: 0,
      yPct: 0,
      wPct: 0.5,
      hPct: 0.1,
    });

    expect(box.width).toBeCloseTo(box.height);
    // canh giữa theo chiều rộng khung: khoảng trống hai bên bằng nhau
    const leftGap = box.x;
    const rightGap = boxW - box.x - box.width;
    expect(leftGap).toBeCloseTo(rightGap, 5);
  });

  it('ảnh rất rộng vào khung vuông: fit theo CHIỀU CAO, tràn chiều rộng và canh giữa', () => {
    const wPct = 0.2;
    const hPct = 0.2;
    const boxW = wPct * A4_WIDTH;
    const boxH = hPct * A4_HEIGHT;
    const box = computeDrawBox(A4_WIDTH, A4_HEIGHT, 400, 50, {
      page: 1,
      xPct: 0,
      yPct: 0,
      wPct,
      hPct,
    });

    // Chiều cao khớp đúng khung, chiều rộng vượt khung nhưng vẫn giữ tỉ lệ ảnh.
    expect(box.height).toBeCloseTo(boxH, 5);
    expect(box.width).toBeGreaterThan(boxW);
    expect(box.width / box.height).toBeCloseTo(400 / 50, 5);

    // canh giữa theo chiều ngang: phần tràn chia đều hai bên (không kẹp lại)
    const leftGap = box.x;
    const rightGap = boxW - box.x - box.width;
    expect(leftGap).toBeCloseTo(rightGap, 5);
  });

  it.each([90, 180, 270] as const)(
    'góc xoay %d độ: hoán đổi kích thước viewport nên khung fit-theo-chiều-cao khác so với 0 độ',
    (angle) => {
      const rect = { page: 1, xPct: 0.1, yPct: 0.1, wPct: 0.2, hPct: 0.1 };
      const boxRotated = computeDrawBox(A4_WIDTH, A4_HEIGHT, 1, 1, rect, angle);
      const boxUpright = computeDrawBox(A4_WIDTH, A4_HEIGHT, 1, 1, rect, 0);

      // hPct đo theo viewport height, mà viewport height ở 90/270 = pageWidth (khác pageHeight)
      // nên box khác nhau giữa hai trường hợp (trừ khi A4_WIDTH === A4_HEIGHT, không phải ở đây).
      expect(boxRotated).not.toEqual(boxUpright);
      expect(boxRotated.width).toBeGreaterThan(0);
      expect(boxRotated.height).toBeGreaterThan(0);
    },
  );
});

describe('stampSignature với trang bị xoay (/Rotate)', () => {
  const rect = { page: 1, xPct: 0.1, yPct: 0.1, wPct: 0.2, hPct: 0.1 };

  it.each([0, 90, 180, 270] as const)(
    'góc xoay %d độ: không ném lỗi, giữ nguyên số trang, hộp vẽ nằm trong biên trang',
    async (angle) => {
      const pdf = await createBlankPdf(1, angle);
      const png = Buffer.from(TINY_PNG_BASE64, 'base64');

      const result = await stampSignature(pdf, { bytes: png, type: 'image/png' }, rect);

      const loaded = await PDFDocument.load(result);
      expect(loaded.getPageCount()).toBe(1);

      // Tái tạo đúng hộp vẽ mà stampSignature đã dùng nội bộ để kiểm biên.
      const box = computeDrawBox(A4_WIDTH, A4_HEIGHT, 1, 1, rect, angle);
      const region = occupiedRegion(box, angle);

      expect(region.minX).toBeGreaterThanOrEqual(-0.01);
      expect(region.maxX).toBeLessThanOrEqual(A4_WIDTH + 0.01);
      expect(region.minY).toBeGreaterThanOrEqual(-0.01);
      expect(region.maxY).toBeLessThanOrEqual(A4_HEIGHT + 0.01);
    },
  );
});

describe('stampSignature', () => {
  it('đóng chữ ký vào PDF mà không đổi số trang', async () => {
    const pdf = await createBlankPdf(1);
    const png = Buffer.from(TINY_PNG_BASE64, 'base64');

    const result = await stampSignature(pdf, { bytes: png, type: 'image/png' }, {
      page: 1,
      xPct: 0.1,
      yPct: 0.1,
      wPct: 0.3,
      hPct: 0.1,
    });

    const loaded = await PDFDocument.load(result);
    expect(loaded.getPageCount()).toBe(1);
  });

  it('ném lỗi khi rect.page = 0', async () => {
    const pdf = await createBlankPdf(1);
    const png = Buffer.from(TINY_PNG_BASE64, 'base64');

    await expect(
      stampSignature(pdf, { bytes: png, type: 'image/png' }, {
        page: 0,
        xPct: 0,
        yPct: 0,
        wPct: 0.1,
        hPct: 0.1,
      }),
    ).rejects.toThrow();
  });

  it('ném lỗi khi rect.page vượt quá số trang tài liệu', async () => {
    const pdf = await createBlankPdf(1);
    const png = Buffer.from(TINY_PNG_BASE64, 'base64');

    await expect(
      stampSignature(pdf, { bytes: png, type: 'image/png' }, {
        page: 99,
        xPct: 0,
        yPct: 0,
        wPct: 0.1,
        hPct: 0.1,
      }),
    ).rejects.toThrow();
  });
});
