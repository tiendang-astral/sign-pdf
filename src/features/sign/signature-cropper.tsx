"use client";

import { useEffect, useRef, useState } from "react";
import { type SourceRect } from "./signature-image";

/** Chiều cao tối đa của vùng xem ảnh trong dialog. */
const VIEW_MAX_HEIGHT = 240;
/** Khung cắt không được nhỏ hơn ngần này (theo pixel ảnh gốc) — tránh kéo nhầm thành 1 điểm. */
const MIN_CROP_SIDE = 40;

type Corner = "nw" | "ne" | "sw" | "se";
type Drag =
  | { mode: "move"; startX: number; startY: number; origin: SourceRect }
  | { mode: "resize"; corner: Corner; anchorX: number; anchorY: number };

interface SignatureCropperProps {
  image: HTMLImageElement;
  /** Object URL còn sống của chính ảnh đó — dùng để hiển thị. */
  src: string;
  /** Khung **khởi tạo** (đã gợi ý sẵn theo vị trí nét ký). Đổi ảnh thì cha remount bằng `key` chứ
   * không đồng bộ ngược vào state — tránh vòng render thừa mỗi lần kéo khung. */
  value: SourceRect;
  /** Chỉ báo lên khi thả tay — dựng lại ảnh xem trước theo từng khung hình lúc kéo thì quá nặng. */
  onCommit: (crop: SourceRect) => void;
}

/**
 * Chọn vùng chữ ký trên ảnh: ảnh gốc nằm dưới, khung cắt và lớp làm mờ đè lên trên. Khung **tự do
 * tỉ lệ** — kéo ngang/dọc độc lập. Lúc ký, server thu ảnh vào khung ký theo chiều cao và **giữ
 * nguyên tỉ lệ**, nên khung cắt càng cao thì chữ ký in ra càng hẹp; cắt sát nét ký là in to nhất.
 */
export function SignatureCropper({ image, src, value, onCommit }: SignatureCropperProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [crop, setCrop] = useState(value);
  const [boxWidth, setBoxWidth] = useState(0);

  // Ảnh vẽ vừa bề ngang, nhưng không cao quá VIEW_MAX_HEIGHT.
  useEffect(() => {
    const element = frameRef.current?.parentElement;
    if (!element) return;
    const update = () => setBoxWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const scale = boxWidth
    ? Math.min(boxWidth / image.naturalWidth, VIEW_MAX_HEIGHT / image.naturalHeight)
    : 0;
  const viewWidth = image.naturalWidth * scale;
  const viewHeight = image.naturalHeight * scale;

  /** Kẹp khung nằm trọn trong ảnh — hai chiều độc lập nhau. */
  const clamp = (next: SourceRect): SourceRect => {
    const width = Math.min(Math.max(MIN_CROP_SIDE, next.width), image.naturalWidth);
    const height = Math.min(Math.max(MIN_CROP_SIDE, next.height), image.naturalHeight);
    return {
      width,
      height,
      x: Math.min(Math.max(0, next.x), image.naturalWidth - width),
      y: Math.min(Math.max(0, next.y), image.naturalHeight - height),
    };
  };

  const startMove = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { mode: "move", startX: event.clientX, startY: event.clientY, origin: crop };
  };

  const startResize = (event: React.PointerEvent, corner: Corner) => {
    // Không để nổi bọt lên khung, nếu không sẽ vừa phóng vừa dời.
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    // Neo ở góc đối diện: kéo góc nào thì góc kia đứng yên.
    dragRef.current = {
      mode: "resize",
      corner,
      anchorX: corner === "nw" || corner === "sw" ? crop.x + crop.width : crop.x,
      anchorY: corner === "nw" || corner === "ne" ? crop.y + crop.height : crop.y,
    };
  };

  const handleMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !scale) return;

    if (drag.mode === "move") {
      setCrop(
        clamp({
          width: drag.origin.width,
          height: drag.origin.height,
          x: drag.origin.x + (event.clientX - drag.startX) / scale,
          y: drag.origin.y + (event.clientY - drag.startY) / scale,
        }),
      );
      return;
    }

    const bounds = frameRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const pointerX = (event.clientX - bounds.left) / scale;
    const pointerY = (event.clientY - bounds.top) / scale;

    // Tỉ lệ TỰ DO: mỗi chiều bám theo đúng khoảng cách từ con trỏ tới góc neo.
    const width = Math.abs(pointerX - drag.anchorX);
    const height = Math.abs(pointerY - drag.anchorY);
    const goingLeft = drag.corner === "nw" || drag.corner === "sw";
    const goingUp = drag.corner === "nw" || drag.corner === "ne";
    setCrop(
      clamp({
        width,
        height,
        x: goingLeft ? drag.anchorX - width : drag.anchorX,
        y: goingUp ? drag.anchorY - height : drag.anchorY,
      }),
    );
  };

  const endDrag = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    onCommit(crop);
  };

  const rect = {
    left: crop.x * scale,
    top: crop.y * scale,
    width: crop.width * scale,
    height: crop.height * scale,
  };

  return (
    <div
      className="flex w-full justify-center overflow-hidden rounded-md border border-input bg-zinc-100"
      style={{ height: viewHeight || VIEW_MAX_HEIGHT }}
    >
      {/* Khung bám sát đúng kích thước ảnh hiển thị — mọi toạ độ overlay quy về gốc ảnh, không phải
          gốc thẻ bao, nên ảnh có bị thu hẹp bề ngang thì khung cắt vẫn khớp. */}
      <div
        ref={frameRef}
        className="relative touch-none select-none"
        style={{ width: viewWidth || "100%", height: viewHeight || "100%" }}
        onPointerMove={handleMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {scale > 0 && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh người dùng vừa chọn, không qua loader */}
            <img
              src={src}
              alt="Ảnh chữ ký vừa chọn"
              draggable={false}
              className="absolute inset-0 size-full select-none"
            />

            {/* 4 dải mờ quanh khung — dựng bằng 4 thẻ thay vì clip-path cho chắc ăn trên mọi trình duyệt. */}
            <div className="absolute inset-x-0 top-0 bg-zinc-900/45" style={{ height: rect.top }} />
            <div
              className="absolute inset-x-0 bottom-0 bg-zinc-900/45"
              style={{ top: rect.top + rect.height }}
            />
            <div
              className="absolute left-0 bg-zinc-900/45"
              style={{ top: rect.top, height: rect.height, width: rect.left }}
            />
            <div
              className="absolute right-0 bg-zinc-900/45"
              style={{ top: rect.top, height: rect.height, left: rect.left + rect.width }}
            />

            <div
              onPointerDown={startMove}
              className="absolute cursor-move border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
              style={rect}
            >
              {(["nw", "ne", "sw", "se"] as Corner[]).map((corner) => (
                <span
                  key={corner}
                  onPointerDown={(event) => startResize(event, corner)}
                  className={cornerClass(corner)}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function cornerClass(corner: Corner) {
  // Vùng chạm 14px — kéo bằng ngón tay trên cảm ứng vẫn trúng.
  const base = "absolute size-3.5 rounded-full border-2 border-zinc-800 bg-white shadow-sm";
  const place = {
    nw: "-top-2 -left-2 cursor-nwse-resize",
    ne: "-top-2 -right-2 cursor-nesw-resize",
    sw: "-bottom-2 -left-2 cursor-nesw-resize",
    se: "-bottom-2 -right-2 cursor-nwse-resize",
  }[corner];
  return `${base} ${place}`;
}
