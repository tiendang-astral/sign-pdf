"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { loadPdfjs, PDF_ASSETS } from "@/lib/load-pdfjs";

const RENDER_SCALE = 1.5;

/** Render mọi trang của PDF ra canvas — xem đúng file đã ký, không phụ thuộc trình xem PDF của trình duyệt. */
export function PdfPreview({ data }: { data: Blob }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;

    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        const buffer = await data.arrayBuffer();
        if (cancelled) return;
        const task = pdfjs.getDocument({ data: buffer, ...PDF_ASSETS });
        destroy = () => task.destroy();
        const doc = await task.promise;
        for (let n = 1; n <= doc.numPages && !cancelled; n += 1) {
          const page = await doc.getPage(n);
          const viewport = page.getViewport({ scale: RENDER_SCALE });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = "mx-auto block h-auto max-w-full bg-white shadow";
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("no canvas");
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          if (!cancelled) container.appendChild(canvas);
        }
        if (!cancelled) setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    })();

    return () => {
      cancelled = true;
      container.replaceChildren();
      void destroy?.();
    };
  }, [data]);

  return (
    <div className="rounded-lg bg-zinc-100 p-4">
      {state === "loading" && (
        <div className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      )}
      {state === "error" && <p className="py-12 text-center text-sm text-destructive">Không hiển thị được file PDF.</p>}
      <div ref={containerRef} className="space-y-4" />
    </div>
  );
}
