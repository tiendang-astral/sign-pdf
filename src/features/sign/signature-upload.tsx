"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AlertTriangle, ImageUp, Loader2 } from "lucide-react";
import { Button } from "@/components/button";
import {
  detectSignatureCrop,
  loadSignatureFile,
  renderCropPng,
  SIGNATURE_ACCEPT,
  SignatureImageError,
  type LoadedSignatureImage,
  type SourceRect,
} from "./signature-image";
import { SignatureCropper } from "./signature-cropper";

/** Ô ca-rô báo hiệu phần trong suốt — quy ước quen thuộc, và là cách duy nhất để nhìn ra nền đã
 * được xoá hay chưa (xem trên nền trắng thì nền trắng còn hay mất đều giống hệt nhau). */
export const TRANSPARENCY_CHECKER = {
  backgroundImage: "repeating-conic-gradient(#f4f4f5 0% 25%, #ffffff 0% 50%)",
  backgroundSize: "16px 16px",
} as const;

export interface SignatureUploadHandle {
  /** PNG đúng bằng thứ đang hiện trong ô xem trước. `null` khi chưa chọn ảnh. */
  toBlob: () => Promise<Blob | null>;
}

interface SignatureUploadProps {
  /** Báo lên cha để bật/tắt nút Lưu — cha không cần biết chi tiết ảnh. */
  onReadyChange?: (ready: boolean) => void;
  /** Dồn lỗi về một chỗ duy nhất của dialog thay vì tự hiện thêm một khối lỗi riêng. */
  onError?: (message: string | null) => void;
}

/**
 * Tải ảnh chữ ký đã ký sẵn trên giấy. Ảnh được vẽ lại qua canvas nên JPG cũng ra PNG đúng định
 * dạng backend nhận, và nền giấy được xoá **tự động** ngay tại trình duyệt trước khi gửi đi.
 */
export const SignatureUpload = forwardRef<SignatureUploadHandle, SignatureUploadProps>(
  function SignatureUpload({ onReadyChange, onError }, ref) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [source, setSource] = useState<LoadedSignatureImage | null>(null);
    const [crop, setCrop] = useState<SourceRect | null>(null);
    const [png, setPng] = useState<Blob | null>(null);
    const [tooFlat, setTooFlat] = useState(false);
    const [rendering, setRendering] = useState(false);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    // Ảnh + khung cắt quyết định hoàn toàn kết quả; dựng lại PNG mỗi lần một trong hai đổi ⇒ thứ
    // người dùng nhìn thấy trong ô xem trước đúng là thứ được lưu.
    useEffect(() => {
      if (!source || !crop) return;
      let cancelled = false;
      setRendering(true);

      renderCropPng(source.image, crop)
        .then(({ png: blob, tooFlatToKey }) => {
          if (cancelled) return;
          setPng(blob);
          setTooFlat(tooFlatToKey);
          onError?.(null);
        })
        .catch((err) => {
          if (cancelled) return;
          setPng(null);
          setTooFlat(false);
          onError?.(
            err instanceof SignatureImageError
              ? err.message
              : "Không xử lý được ảnh chữ ký, vui lòng thử ảnh khác",
          );
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });

      return () => {
        cancelled = true;
      };
    }, [source, crop, onError]);

    // Object URL của ảnh gốc phải sống suốt lúc khung cắt còn hiển thị nó — chỉ thu hồi khi đổi ảnh
    // hoặc rời dialog.
    useEffect(() => {
      if (!source) return;
      return () => URL.revokeObjectURL(source.url);
    }, [source]);

    useEffect(() => {
      if (!png) {
        setPreviewUrl(null);
        return;
      }
      const url = URL.createObjectURL(png);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }, [png]);

    useEffect(() => {
      onReadyChange?.(Boolean(png) && !rendering);
    }, [png, rendering, onReadyChange]);

    useImperativeHandle(ref, () => ({ toBlob: async () => png }), [png]);

    const handlePick = async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      // Xoá value để chọn lại đúng file vừa rồi vẫn kích hoạt onChange.
      event.target.value = "";
      if (!file) return;

      onError?.(null);
      try {
        const picked = await loadSignatureFile(file);
        // Gợi ý sẵn khung ôm lấy nét ký để người dùng chỉ phải chỉnh, không phải kéo từ đầu.
        setCrop(detectSignatureCrop(picked.image));
        setSource(picked);
      } catch (err) {
        setSource(null);
        setCrop(null);
        setPng(null);
        onError?.(
          err instanceof SignatureImageError ? err.message : "Không mở được ảnh, vui lòng thử ảnh khác",
        );
      }
    };

    return (
      <div className="grid gap-4">
        <input
          ref={inputRef}
          type="file"
          accept={SIGNATURE_ACCEPT}
          onChange={handlePick}
          className="hidden"
        />

        {source && crop ? (
          <>
            {/* key theo ảnh: chọn ảnh khác thì cropper mount lại với khung gợi ý mới. */}
            <SignatureCropper
              key={source.url}
              image={source.image}
              src={source.url}
              value={crop}
              onCommit={setCrop}
            />
            <p className="text-xs text-muted-foreground">
              Kéo khung để chọn vùng chữ ký, kéo 4 góc để phóng to/thu nhỏ — cắt sát chữ ký thì in ra
              to và cân nhất.
            </p>

            <div
              style={TRANSPARENCY_CHECKER}
              className="flex h-28 items-center justify-center rounded-md border border-input p-3"
            >
              {rendering ? (
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              ) : (
                previewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- blob URL dựng tại chỗ, không qua loader ảnh
                  <img
                    src={previewUrl}
                    alt="Xem trước chữ ký sẽ lưu"
                    className="max-h-full w-auto object-contain"
                  />
                )
              )}
            </div>

            {tooFlat ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>
                  Ảnh quá tối hoặc quá mờ nên không tách được nền giấy. Hãy chụp lại ở nơi đủ sáng,
                  đặt giấy phẳng và không để bóng đổ lên giấy.
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Đây là chữ ký sẽ in ra — nền giấy đã xoá tự động, ô ca-rô là phần trong suốt.
              </p>
            )}

            <Button type="button" variant="ghost" size="sm" onClick={() => inputRef.current?.click()}>
              <ImageUp className="size-4" />
              Chọn ảnh khác
            </Button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex h-44 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-input bg-white text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
          >
            <ImageUp className="size-6" />
            <span className="text-sm font-medium">Chọn ảnh chữ ký (PNG, JPG hoặc PDF)</span>
            <span className="px-6 text-center text-xs">
              Ký lên giấy trắng bằng bút mực đậm rồi chụp lại — nền giấy sẽ được xoá tự động.
            </span>
          </button>
        )}
      </div>
    );
  },
);
