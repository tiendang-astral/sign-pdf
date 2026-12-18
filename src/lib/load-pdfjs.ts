"use client";

// pdfjs-dist chỉ nạp khi thật sự cần (import động) — không kéo thư viện render PDF nặng vào bundle chung.
export type PdfjsModule = typeof import("pdfjs-dist");

// Font chuẩn / CMap / wasm tự host (copy bởi `npm run pdfjs-assets`): thiếu thì PDF dùng font không nhúng
// hoặc ảnh JPX hiển thị sai, bản xem trước lệch với file thật.
export const PDF_ASSETS = {
  cMapUrl: "/pdfjs/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  wasmUrl: "/pdfjs/wasm/",
};

let pdfjsPromise: Promise<PdfjsModule> | null = null;
export function loadPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((mod) => {
      // Worker đã copy sẵn ở public/, KHÔNG trỏ CDN.
      mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return mod;
    });
  }
  return pdfjsPromise;
}
