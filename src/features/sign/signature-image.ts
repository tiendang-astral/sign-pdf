"use client";

import { loadPdfjs, PDF_ASSETS } from "@/lib/load-pdfjs";

/** Viền thừa quanh nét ký được cắt bỏ, chừa lại đúng ngần này pixel cho thoáng. */
const TRIM_PADDING = 6;

/** Backend chỉ nhận PNG — JPG/PDF được vẽ lại qua canvas rồi xuất PNG trước khi gửi. */
const ACCEPTED_TYPES = ["image/png", "image/jpeg", "application/pdf"];
export const SIGNATURE_ACCEPT = ACCEPTED_TYPES.join(",");

/** Nhỏ hơn hạn mức 2MB của `PUT /api/signature` — chặn tại chỗ để không phải chờ server từ chối. */
const MAX_BYTES = 1024 * 1024;

/** 1200px là thừa đủ nét khi đóng vào PDF; hạ dần khi PNG còn vượt hạn mức. */
const RENDER_WIDTHS = [1200, 900, 600];

/** Bề rộng của lượt dò khung — chỉ cần đủ để tìm nét ký, không phải để giữ chi tiết. */
const DETECT_WIDTH = 700;

/**
 * Chênh lệch sáng tối thiểu giữa giấy và mực **sau khi đã làm phẳng chiếu sáng**. Dưới mức này thì
 * ảnh không có nét ký thật (chụp quá mờ, quá tối, hoặc không phải ảnh chữ ký).
 */
const MIN_CONTRAST = 12;

/** Bản đồ ánh sáng dựng trên ảnh thu nhỏ cỡ này — đủ thô để nét ký tan vào nền. */
const ILLUMINATION_WIDTH = 48;
/** Bán kính lấy cực đại cục bộ (theo ô của bản thu nhỏ). */
const ILLUMINATION_RADIUS = 2;

/** Ngưỡng Otsu bị kẹp vào dải này phòng ảnh dị thường làm nó nhảy ra giá trị vô lý. */
const THRESHOLD_MIN = 120;
const THRESHOLD_MAX = 235;
/**
 * Dải chuyển tiếp chạy **từ ngưỡng lên phía giấy**, cho rìa nét mờ dần thay vì răng cưa. Chiều này
 * quan trọng: mực phải đục hẳn từ ngưỡng trở xuống. Đặt ngược lại (đục dần từ ngưỡng xuống phía
 * mực) thì chữ ký bút bi nhạt chỉ còn ~15% độ đục và bút chì mất sạch, vì mức sáng của mực nằm sát
 * ngay dưới ngưỡng.
 */
const SOFT_EDGE_RATIO = 0.5;

/** Ảnh vốn đã có vùng trong suốt quá tỉ lệ này thì coi như đã được tách nền sẵn, không đụng vào. */
const ALREADY_CUT_OUT_RATIO = 0.05;

/**
 * Lỗi có thông điệp viết sẵn cho người dùng cuối. Lỗi không thuộc kiểu này (bug, trình duyệt lạ)
 * phải hiện thông điệp chung — không đẩy chi tiết kỹ thuật lên giao diện.
 */
export class SignatureImageError extends Error {}

export interface RenderedSignature {
  png: Blob;
  /** Không tách được nền (ảnh quá mờ/tối, hoặc không phải chữ ký trên giấy) — UI cần báo cho người
   * dùng biết để chụp lại, thay vì im lặng trả về ảnh y như cũ. */
  tooFlatToKey: boolean;
}

export interface LoadedSignatureImage {
  image: HTMLImageElement;
  /**
   * Object URL **còn sống** — khung cắt hiển thị ảnh gốc bằng `<img src>` nên không được thu hồi
   * sớm. (Canvas thì vẫn vẽ được từ ảnh đã decode dù URL chết, nên lỗi này chỉ lộ ra ở phần hiển
   * thị.) Caller có trách nhiệm gọi `URL.revokeObjectURL` khi thôi dùng.
   */
  url: string;
}

/** Trang 1 của PDF được vẽ ra cạnh dài cỡ này — đủ nét để cắt vùng chữ ký trên bản scan A4. */
const PDF_RENDER_LONG_SIDE = 4000;

/** Vẽ trang 1 của PDF ra PNG (pdf.js tô nền trắng nên bước tách nền xử lý như ảnh chụp giấy). */
async function renderPdfFirstPage(file: File): Promise<Blob> {
  const pdfjs = await loadPdfjs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer(), ...PDF_ASSETS });
  try {
    const page = await (await loadingTask.promise).getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: PDF_RENDER_LONG_SIDE / Math.max(base.width, base.height) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new SignatureImageError("Trình duyệt không hỗ trợ đọc PDF.");
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new SignatureImageError("Không đọc được file PDF này.");
    return png;
  } catch (error) {
    throw error instanceof SignatureImageError
      ? error
      : new SignatureImageError("Không đọc được file PDF này. Hãy thử file khác.");
  } finally {
    void loadingTask.destroy();
  }
}

/** Đọc file người dùng chọn (ảnh, hoặc PDF → lấy trang 1). */
export async function loadSignatureFile(file: File): Promise<LoadedSignatureImage> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    throw new SignatureImageError("Chỉ nhận ảnh PNG, JPG hoặc file PDF.");
  }

  const source = file.type === "application/pdf" ? await renderPdfFirstPage(file) : file;
  const url = URL.createObjectURL(source);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new SignatureImageError("Không mở được ảnh này. Hãy thử ảnh khác."));
      element.src = url;
    });
    return { image, url };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/**
 * Ảnh chữ ký → PNG nền trong, sẵn sàng upload. Thử lần lượt các mức thu nhỏ cho tới khi file lọt
 * hạn mức 1MB (ảnh chụp điện thoại nhiều nhiễu nên PNG 600px vẫn có thể vượt).
 */
/**
 * Đệm quanh nét ký của khung gợi ý — theo % cạnh dài của chính khung đó, để chữ ký không dính sát
 * viền. Khung này **không khoá tỉ lệ**: người ký tự kéo tuỳ ý (xem `SignatureCropper`).
 */
const SUGGESTED_PADDING_RATIO = 0.06;

/**
 * Khung cắt gợi ý sẵn cho người dùng: dò nét ký nằm ở đâu rồi nới ra một chút cho thoáng. Người dùng
 * chỉ cần chỉnh lại nếu chưa ưng, không phải kéo từ đầu.
 */
export function detectSignatureCrop(image: HTMLImageElement): SourceRect {
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new SignatureImageError("Không đọc được ảnh chữ ký. Hãy thử ảnh khác.");
  }
  const detect = rasterize(image, wholeImage(image), Math.min(DETECT_WIDTH, image.naturalWidth));
  const found = findInkBox(detect.canvas);
  const rect = found ? toSourceRect(found, image, detect.canvas.width) : wholeImage(image);
  return padRect(rect, image, Math.max(rect.width, rect.height) * SUGGESTED_PADDING_RATIO);
}

/** Nới khung đều 4 phía rồi kẹp lại cho nằm trọn trong ảnh. */
function padRect(rect: SourceRect, image: HTMLImageElement, padding: number): SourceRect {
  const width = Math.min(rect.width + padding * 2, image.naturalWidth);
  const height = Math.min(rect.height + padding * 2, image.naturalHeight);
  return {
    width,
    height,
    x: Math.min(Math.max(0, rect.x - padding), image.naturalWidth - width),
    y: Math.min(Math.max(0, rect.y - padding), image.naturalHeight - height),
  };
}

/**
 * Cắt đúng khung người dùng chọn rồi tách nền — **không tự cắt sát nét ký nữa**. Người dùng đã tự
 * quyết định khung (tỉ lệ tự do) thì phần giấy thừa trong khung là cố ý; nó trong suốt nên không in
 * ra, chỉ ảnh hưởng cỡ chữ ký khi backend thu ảnh vào ô ký.
 */
export async function renderCropPng(
  image: HTMLImageElement,
  crop: SourceRect,
): Promise<RenderedSignature> {
  const cropWidth = Math.max(1, Math.round(crop.width));
  const widths = [...new Set(RENDER_WIDTHS.map((width) => Math.min(width, cropWidth)))];

  for (const width of widths) {
    const pass = rasterize(image, crop, width);
    const png = await new Promise<Blob | null>((resolve) =>
      pass.canvas.toBlob(resolve, "image/png"),
    );
    if (png && png.size <= MAX_BYTES) return { png, tooFlatToKey: !pass.keyed };
  }
  throw new SignatureImageError(
    "Ảnh chữ ký quá nặng. Hãy thu nhỏ khung cắt lại rồi thử lại.",
  );
}

export interface SourceRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const wholeImage = (image: HTMLImageElement): SourceRect => ({
  x: 0,
  y: 0,
  width: image.naturalWidth,
  height: image.naturalHeight,
});

/** Khung nét ký (toạ độ trên canvas lượt dò) → toạ độ trên ảnh gốc. */
function toSourceRect(box: InkBox, image: HTMLImageElement, detectWidth: number): SourceRect {
  const ratio = image.naturalWidth / detectWidth;
  const x = Math.max(0, Math.floor(box.minX * ratio));
  const y = Math.max(0, Math.floor(box.minY * ratio));
  return {
    x,
    y,
    width: Math.max(1, Math.min(image.naturalWidth - x, Math.ceil((box.maxX - box.minX + 1) * ratio))),
    height: Math.max(1, Math.min(image.naturalHeight - y, Math.ceil((box.maxY - box.minY + 1) * ratio))),
  };
}

/** Vẽ 1 vùng của ảnh gốc ra canvas ở bề rộng cho trước rồi tách nền. */
function rasterize(image: HTMLImageElement, source: SourceRect, width: number) {
  const height = Math.max(1, Math.round((source.height * width) / source.width));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width);
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new SignatureImageError("Trình duyệt không xử lý được ảnh chữ ký.");
  ctx.drawImage(
    image,
    source.x,
    source.y,
    source.width,
    source.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );

  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const keyed = scanify(pixels, canvas);
  ctx.putImageData(pixels, 0, 0);
  return { canvas, keyed };
}

/**
 * Biến ảnh chụp trên giấy thành bản "như đã scan": nền giấy trong suốt, nét ký đậm đều — **hoàn
 * toàn tự động**, không có tham số nào để người dùng chỉnh.
 *
 * Điểm mấu chốt là **làm phẳng chiếu sáng**: ảnh chụp điện thoại luôn có góc sáng góc tối, nên mọi
 * cách cắt theo một ngưỡng chung đều hoặc để sót mảng xám ở góc tối, hoặc ăn mất nét ở góc sáng.
 * Ở đây ước lượng độ sáng của **riêng tờ giấy** tại từng điểm rồi chia ảnh cho bản đồ đó — sau bước
 * này giấy trắng đều khắp khung bất kể chụp trong điều kiện nào, và một ngưỡng chung mới dùng được.
 * Ngưỡng đó tự chọn bằng Otsu (tách 2 cụm mực/giấy sao cho phương sai giữa 2 cụm lớn nhất).
 *
 * Trả `false` khi ảnh không có đủ tương phản để tách — caller báo cho người dùng.
 */
function scanify(image: ImageData, source: HTMLCanvasElement): boolean {
  const { data, width, height } = image;
  const pixelCount = width * height;

  // Ảnh PNG vốn đã tách nền sẵn thì giữ nguyên: chia cho bản đồ ánh sáng dựng từ vùng trong suốt sẽ
  // phá hỏng ảnh đang hoàn hảo.
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] === 0) transparent += 1;
  }
  if (transparent > pixelCount * ALREADY_CUT_OUT_RATIO) return true;

  const paperLight = estimateIllumination(source, width, height);

  // Chia từng kênh cho độ sáng của giấy tại chính điểm đó → bóng đổ biến mất, giấy về trắng, mực
  // giữ được sắc (bút xanh vẫn xanh). Làm trên bản sao để còn đường lùi nếu ảnh không đạt.
  const flattened = new Uint8ClampedArray(data.length);
  const histogram = new Uint32Array(256);
  for (let p = 0; p < pixelCount; p += 1) {
    const i = p * 4;
    const light = Math.max(1, paperLight[p]);
    for (let c = 0; c < 3; c += 1) {
      flattened[i + c] = (data[i + c] * 255) / light;
    }
    flattened[i + 3] = data[i + 3];
    histogram[luminanceAt(flattened, i)] += 1;
  }

  const ink = percentile(histogram, pixelCount, 0.02);
  if (percentile(histogram, pixelCount, 0.9) - ink < MIN_CONTRAST) return false;

  const threshold = Math.min(
    THRESHOLD_MAX,
    Math.max(THRESHOLD_MIN, otsuThreshold(histogram, pixelCount)),
  );
  const fadeTo = threshold + (255 - threshold) * SOFT_EDGE_RATIO;

  for (let p = 0; p < pixelCount; p += 1) {
    const i = p * 4;
    // Kéo mực về đen hẳn: sau khi làm phẳng, điểm tối nhất vẫn có thể là xám nếu chụp thiếu sáng.
    for (let c = 0; c < 3; c += 1) {
      data[i + c] = ((flattened[i + c] - ink) * 255) / (255 - ink);
    }
    const opacity = Math.min(
      1,
      Math.max(0, (fadeTo - luminanceAt(flattened, i)) / (fadeTo - threshold)),
    );
    data[i + 3] = Math.round(data[i + 3] * opacity);
  }
  return true;
}

/**
 * Độ sáng của **tờ giấy** tại từng điểm ảnh. Dựng trên bản thu nhỏ rồi lấy **cực đại cục bộ** chứ
 * không phải trung bình: quanh mỗi điểm, chỗ sáng nhất chính là giấy, nên nét ký bị loại khỏi bản
 * đồ và không tự làm sáng chính nó ở bước chia. Làm mượt rồi phóng to lại bằng nội suy của trình
 * duyệt để không sinh vệt ô vuông.
 */
function estimateIllumination(source: HTMLCanvasElement, width: number, height: number) {
  const smallWidth = Math.max(1, Math.min(ILLUMINATION_WIDTH, width));
  const smallHeight = Math.max(1, Math.round((height * smallWidth) / width));

  const small = document.createElement("canvas");
  small.width = smallWidth;
  small.height = smallHeight;
  const smallCtx = small.getContext("2d");
  if (!smallCtx) throw new SignatureImageError("Trình duyệt không xử lý được ảnh chữ ký.");
  smallCtx.imageSmoothingEnabled = true;
  smallCtx.imageSmoothingQuality = "high";
  smallCtx.drawImage(source, 0, 0, smallWidth, smallHeight);

  const smallImage = smallCtx.getImageData(0, 0, smallWidth, smallHeight);
  let map = new Uint8ClampedArray(smallWidth * smallHeight);
  for (let p = 0; p < map.length; p += 1) map[p] = luminanceAt(smallImage.data, p * 4);

  map = localMaximum(map, smallWidth, smallHeight, ILLUMINATION_RADIUS);
  map = boxBlur(map, smallWidth, smallHeight, ILLUMINATION_RADIUS);

  for (let p = 0; p < map.length; p += 1) {
    const i = p * 4;
    smallImage.data[i] = smallImage.data[i + 1] = smallImage.data[i + 2] = map[p];
    smallImage.data[i + 3] = 255;
  }
  smallCtx.putImageData(smallImage, 0, 0);

  const full = document.createElement("canvas");
  full.width = width;
  full.height = height;
  const fullCtx = full.getContext("2d");
  if (!fullCtx) throw new SignatureImageError("Trình duyệt không xử lý được ảnh chữ ký.");
  fullCtx.imageSmoothingEnabled = true;
  fullCtx.imageSmoothingQuality = "high";
  fullCtx.drawImage(small, 0, 0, width, height);

  const fullData = fullCtx.getImageData(0, 0, width, height).data;
  const light = new Uint8ClampedArray(width * height);
  for (let p = 0; p < light.length; p += 1) light[p] = fullData[p * 4];
  return light;
}

/** Cực đại cục bộ, tách 2 chiều cho rẻ (max theo hàng rồi max theo cột). */
function localMaximum(map: Uint8ClampedArray, width: number, height: number, radius: number) {
  const pass = new Uint8ClampedArray(map.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let best = 0;
      for (let d = -radius; d <= radius; d += 1) {
        const sx = Math.min(width - 1, Math.max(0, x + d));
        if (map[y * width + sx] > best) best = map[y * width + sx];
      }
      pass[y * width + x] = best;
    }
  }

  const out = new Uint8ClampedArray(map.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let best = 0;
      for (let d = -radius; d <= radius; d += 1) {
        const sy = Math.min(height - 1, Math.max(0, y + d));
        if (pass[sy * width + x] > best) best = pass[sy * width + x];
      }
      out[y * width + x] = best;
    }
  }
  return out;
}

/** Làm mượt bản đồ sau khi lấy cực đại, tránh bậc thang khi phóng to lại. */
function boxBlur(map: Uint8ClampedArray, width: number, height: number, radius: number) {
  const pass = new Uint8ClampedArray(map.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let n = 0;
      for (let d = -radius; d <= radius; d += 1) {
        const sx = Math.min(width - 1, Math.max(0, x + d));
        sum += map[y * width + sx];
        n += 1;
      }
      pass[y * width + x] = sum / n;
    }
  }

  const out = new Uint8ClampedArray(map.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let n = 0;
      for (let d = -radius; d <= radius; d += 1) {
        const sy = Math.min(height - 1, Math.max(0, y + d));
        sum += pass[sy * width + x];
        n += 1;
      }
      out[y * width + x] = sum / n;
    }
  }
  return out;
}

/** Ngưỡng tách mực/giấy tự chọn theo Otsu — mức làm phương sai giữa 2 cụm lớn nhất. */
function otsuThreshold(histogram: Uint32Array, total: number) {
  let weightedSum = 0;
  for (let level = 0; level < 256; level += 1) weightedSum += level * histogram[level];

  let darkWeight = 0;
  let darkSum = 0;
  let best = 0;
  let bestVariance = -1;
  for (let level = 0; level < 256; level += 1) {
    darkWeight += histogram[level];
    if (darkWeight === 0) continue;
    const lightWeight = total - darkWeight;
    if (lightWeight === 0) break;

    darkSum += level * histogram[level];
    const meanGap = darkSum / darkWeight - (weightedSum - darkSum) / lightWeight;
    const variance = darkWeight * lightWeight * meanGap * meanGap;
    if (variance > bestVariance) {
      bestVariance = variance;
      best = level;
    }
  }
  return best;
}

function luminanceAt(data: Uint8ClampedArray, index: number) {
  return Math.round((data[index] * 299 + data[index + 1] * 587 + data[index + 2] * 114) / 1000);
}

/** Mức sáng mà `ratio` phần điểm ảnh nằm dưới nó — bền với nhiễu hơn là lấy min/max. */
function percentile(histogram: Uint32Array, total: number, ratio: number) {
  const target = total * ratio;
  let seen = 0;
  for (let level = 0; level < histogram.length; level += 1) {
    seen += histogram[level];
    if (seen >= target) return level;
  }
  return 255;
}

interface InkBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Khung bao của phần không trong suốt, đã chừa viền cho thoáng. `null` khi canvas rỗng. */
function findInkBox(canvas: HTMLCanvasElement): InkBox | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { width, height } = canvas;
  const { data } = ctx.getImageData(0, 0, width, height);

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;

  return {
    minX: Math.max(0, minX - TRIM_PADDING),
    minY: Math.max(0, minY - TRIM_PADDING),
    maxX: Math.min(width - 1, maxX + TRIM_PADDING),
    maxY: Math.min(height - 1, maxY + TRIM_PADDING),
  };
}

/** Cắt canvas về đúng khung chứa nét ký (bỏ vùng trong suốt thừa) để chữ ký không bị lệch khi in. */
export function trimToInk(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const box = findInkBox(canvas);
  if (!box) return null;

  const output = document.createElement("canvas");
  output.width = box.maxX - box.minX + 1;
  output.height = box.maxY - box.minY + 1;
  output
    .getContext("2d")
    ?.drawImage(canvas, box.minX, box.minY, output.width, output.height, 0, 0, output.width, output.height);
  return output;
}
