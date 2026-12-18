"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/button";
import { loadPdfjs, PDF_ASSETS, type PdfjsModule } from "@/lib/load-pdfjs";
import type { SignatureRect as SignatureArea } from "@/lib/pdf-sign";

type PdfDocumentProxy = Awaited<ReturnType<PdfjsModule["getDocument"]>["promise"]>;

const RENDER_SCALE = 1.3;
/** Khung kéo nhỏ hơn ngưỡng này (nhấp chuột nhầm) thì bỏ qua, không tính là một lượt chọn. */
const MIN_BOX_PX = 6;

interface PixelBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function SignatureAreaStep({
  file,
  value,
  onChange,
  signatureUrl,
}: {
  file: File;
  /** Ảnh chữ ký hiện trong khung để thấy trước kết quả. */
  signatureUrl?: string;
  value: SignatureArea | null;
  onChange: (area: SignatureArea | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<PdfDocumentProxy | null>(null);
  // `destroy()` nằm ở loading task (đối tượng trả về từ `getDocument`), không phải ở `PDFDocumentProxy`.
  const loadingTaskRef = useRef<ReturnType<PdfjsModule["getDocument"]> | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [dragBox, setDragBox] = useState<PixelBox | null>(null);

  const [loadedFile, setLoadedFile] = useState(file);
  if (loadedFile !== file) {
    setLoadedFile(file);
    setLoading(true);
    setError(null);
    setPage(1);
  }

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        const buffer = await file.arrayBuffer();
        const loadingTask = pdfjs.getDocument({ data: buffer, ...PDF_ASSETS });
        loadingTaskRef.current = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) return;
        docRef.current = doc;
        setNumPages(doc.numPages);
      } catch {
        if (!cancelled) setError("Không đọc được file PDF, vui lòng chọn file khác.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      void loadingTaskRef.current?.destroy();
      loadingTaskRef.current = null;
      docRef.current = null;
    };
  }, [file]);

  // Vẽ lại trang hiện tại lên canvas mỗi khi tài liệu sẵn sàng hoặc người dùng đổi trang.
  useEffect(() => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || loading || error) return;
    let cancelled = false;

    (async () => {
      const pdfPage = await doc.getPage(page);
      if (cancelled) return;
      const viewport = pdfPage.getViewport({ scale: RENDER_SCALE });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
      if (cancelled) return;
      setCanvasSize({ width: viewport.width, height: viewport.height });
    })();

    return () => {
      cancelled = true;
    };
  }, [page, loading, error, numPages]);

  // Canvas không bị CSS scale (không `max-w-full`) nên toạ độ pixel đọc từ overlay luôn khớp 1:1 với
  // `canvas.width/height` — vì vậy quy đổi tỉ lệ ở dưới không lệch dù trang PDF to hơn khung nhìn.
  const savedBox: PixelBox | null =
    value && value.page === page && canvasSize.width > 0
      ? {
          left: value.xPct * canvasSize.width,
          top: value.yPct * canvasSize.height,
          width: value.wPct * canvasSize.width,
          height: value.hPct * canvasSize.height,
        }
      : null;

  const box = dragBox ?? savedBox;

  const getOverlayPoint = (event: React.MouseEvent): { x: number; y: number } => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return {
      x: Math.min(Math.max(event.clientX - rect.left, 0), rect.width),
      y: Math.min(Math.max(event.clientY - rect.top, 0), rect.height),
    };
  };

  const onMouseDown = (event: React.MouseEvent) => {
    const point = getOverlayPoint(event);
    dragStart.current = point;
    setDragBox({ left: point.x, top: point.y, width: 0, height: 0 });
  };

  const onMouseMove = (event: React.MouseEvent) => {
    const start = dragStart.current;
    if (!start) return;
    const point = getOverlayPoint(event);
    setDragBox({
      left: Math.min(start.x, point.x),
      top: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    });
  };

  const finishDrag = () => {
    if (!dragStart.current) return;
    dragStart.current = null;
    const finished = dragBox;
    setDragBox(null);
    if (!finished || finished.width < MIN_BOX_PX || finished.height < MIN_BOX_PX || canvasSize.width === 0) return;
    // Lưu TỈ LỆ 0..1 so với kích thước trang PDF, KHÔNG phải pixel màn hình: máy khác hoặc zoom khác
    // sẽ render canvas ở độ phân giải khác, nhưng tỉ lệ này vẫn trỏ đúng vị trí trên trang khi in.
    onChange({
      page,
      xPct: finished.left / canvasSize.width,
      yPct: finished.top / canvasSize.height,
      wPct: finished.width / canvasSize.width,
      hPct: finished.height / canvasSize.height,
    });
  };

  return (
    <div className="space-y-3">

      <div className="max-h-[62vh] w-full overflow-auto rounded-lg border border-border bg-zinc-100 p-4">
        {loading && (
          <div className="flex h-64 items-center justify-center text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        )}
        {!loading && error && <p className="px-4 py-12 text-center text-sm text-destructive">{error}</p>}
        {!loading && !error && (
          <div className="relative inline-block">
            <canvas ref={canvasRef} className="block" />
            <div
              ref={overlayRef}
              className="absolute inset-0 cursor-crosshair select-none"
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={finishDrag}
              onMouseLeave={finishDrag}
            >
              {box && (
                <div
                  className={`absolute border-2 border-dashed border-primary ${signatureUrl ? "" : "bg-primary/15"}`}
                  style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
                >
                  {signatureUrl && (
                    // Khớp cách server đóng dấu (computeDrawBox): cao bằng khung (tính cả viền 2px), giữ tỉ lệ, canh giữa, được tràn ngang.
                    // eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư qua API có phiên
                    <img
                      src={signatureUrl}
                      alt=""
                      draggable={false}
                      className="pointer-events-none absolute -top-0.5 left-1/2 h-[calc(100%+4px)] w-auto max-w-none -translate-x-1/2"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {!loading && !error && numPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <ChevronLeft className="size-4" />
            Trang trước
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">
            Trang {page}/{numPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= numPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Trang sau
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}

      {value ? (
        <div className="flex flex-wrap items-center justify-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <Check className="size-3.5" />
            Đã chọn vùng ký ở trang {value.page}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(null)}>
            <RotateCcw className="size-4" />
            Vẽ lại
          </Button>
        </div>
      ) : (
        <p className="text-center text-xs text-amber-700">
          Hãy kéo chuột trên bản xem trước để chọn vùng đóng chữ ký trước khi tiếp tục.
        </p>
      )}
    </div>
  );
}
