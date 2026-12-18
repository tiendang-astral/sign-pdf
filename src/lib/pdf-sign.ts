import type { SignatureImageType } from './file-check';
import { PDFDocument, degrees } from 'pdf-lib';

export interface SignatureRect {
  /** 1-based: trang 1 là trang đầu tiên. */
  page: number;
  /** 0..1, mép trái khung so với chiều rộng trang. */
  xPct: number;
  /** 0..1, mép TRÊN khung so với chiều cao trang. */
  yPct: number;
  /** 0..1, chiều rộng khung so với chiều rộng trang. */
  wPct: number;
  /** 0..1, chiều cao khung so với chiều cao trang. */
  hPct: number;
}

export interface DrawBox {
  /** Toạ độ pdf-lib: tính từ góc DƯỚI-trái, trong hệ MediaBox chưa xoay. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Chuẩn hoá /Rotate về 0/90/180/270 (clockwise), xử lý cả giá trị âm hoặc > 360
 * (pdf-lib lưu nguyên giá trị đã set, không tự chuẩn hoá khi đọc lại).
 */
export function normalizeRotation(angle: number): 0 | 90 | 180 | 270 {
  const normalized = (((Math.round(angle / 90) * 90) % 360) + 360) % 360;
  return normalized as 0 | 90 | 180 | 270;
}

export function computeDrawBox(
  pageWidth: number,
  pageHeight: number,
  imageWidth: number,
  imageHeight: number,
  rect: SignatureRect,
  rotationAngle = 0,
): DrawBox {
  const angle = normalizeRotation(rotationAngle);

  // Kích thước viewport = kích thước người dùng THẤY (đã áp /Rotate).
  // 90/270 hoán đổi rộng/cao so với MediaBox gốc; 0/180 giữ nguyên.
  const swapped = angle === 90 || angle === 270;
  const viewportWidth = swapped ? pageHeight : pageWidth;
  const viewportHeight = swapped ? pageWidth : pageHeight;

  const boxLeft = rect.xPct * viewportWidth;
  const boxTop = rect.yPct * viewportHeight;
  const boxW = rect.wPct * viewportWidth;
  const boxH = rect.hPct * viewportHeight;

  // Ưu tiên lấp đầy CHIỀU CAO khung ký, giữ tỉ lệ ảnh, chấp nhận tràn chiều rộng.
  const scale = boxH / imageHeight;
  const width = imageWidth * scale;
  const height = imageHeight * scale;

  // Vị trí (đỉnh trên-trái) ảnh khi ĐỨNG THẲNG trong hệ pixel viewport (gốc trên-trái, y hướng xuống).
  // Canh giữa chiều ngang (có thể âm nếu ảnh tràn ra ngoài khung — không kẹp lại) và chiều dọc.
  const drawLeft = boxLeft + (boxW - width) / 2;
  const drawTop = boxTop + (boxH - height) / 2;

  // Góc dưới-trái của ảnh khi đứng thẳng — đây là điểm neo (0,0) cục bộ mà pdf-lib
  // dùng làm tâm xoay khi drawImage nhận option `rotate`.
  const anchorPx = drawLeft;
  const anchorPy = drawTop + height;

  // Quy điểm neo từ hệ viewport (đã xoay, gốc trên-trái, y xuống) sang hệ MediaBox
  // gốc (chưa xoay, gốc dưới-trái, y lên) mà pdf-lib dùng để vẽ.
  // Công thức suy ra từ việc /Rotate xoay toàn bộ nội dung theo chiều kim đồng hồ
  // một góc `angle` khi hiển thị; đây là phép biến đổi NGƯỢC lại (viewport -> media).
  let x: number;
  let y: number;
  switch (angle) {
    case 90:
      x = anchorPy;
      y = anchorPx;
      break;
    case 180:
      x = pageWidth - anchorPx;
      y = anchorPy;
      break;
    case 270:
      x = pageWidth - anchorPy;
      y = pageHeight - anchorPx;
      break;
    default:
      x = anchorPx;
      y = pageHeight - anchorPy;
  }

  return { x, y, width, height };
}

export async function stampSignature(
  pdf: Buffer,
  signature: { bytes: Buffer; type: SignatureImageType },
  rect: SignatureRect,
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.load(pdf);
  const pageCount = pdfDoc.getPageCount();

  if (rect.page < 1 || rect.page > pageCount) {
    throw new Error(
      `Trang ký (${rect.page}) nằm ngoài tài liệu (${pageCount} trang)`,
    );
  }

  const image =
    signature.type === 'image/png'
      ? await pdfDoc.embedPng(signature.bytes)
      : await pdfDoc.embedJpg(signature.bytes);
  const page = pdfDoc.getPage(rect.page - 1);
  // page.getSize() trả kích thước MediaBox GỐC, chưa áp /Rotate.
  const { width: pageWidth, height: pageHeight } = page.getSize();
  const angle = normalizeRotation(page.getRotation().angle);

  const box = computeDrawBox(
    pageWidth,
    pageHeight,
    image.width,
    image.height,
    rect,
    angle,
  );
  // `rotate` bù lại /Rotate của trang để ảnh hiển thị đúng chiều đọc; điểm neo (x, y)
  // trong `box` đã được tính riêng cho từng góc ở computeDrawBox.
  page.drawImage(image, { ...box, rotate: degrees(angle) });

  return Buffer.from(await pdfDoc.save());
}

