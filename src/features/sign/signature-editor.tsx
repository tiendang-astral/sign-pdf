"use client";

import { useRef, useState } from "react";
import { Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/button";
import { Modal } from "@/components/modal";
import { SignatureUpload, TRANSPARENCY_CHECKER, type SignatureUploadHandle } from "./signature-upload";

export function SignatureModal({
  signatureUrl,
  onClose,
  onSaved,
  onUnauthorized,
}: {
  signatureUrl: string | null;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
}) {
  const [editing, setEditing] = useState(!signatureUrl);
  return (
    <Modal title="Chữ ký" onClose={onClose}>
      {editing || !signatureUrl ? (
        <SignatureEditor
          onCancel={signatureUrl ? () => setEditing(false) : onClose}
          onSaved={() => {
            setEditing(false);
            onSaved();
          }}
          onUnauthorized={onUnauthorized}
        />
      ) : (
        <div className="grid gap-4">
          <div
            style={TRANSPARENCY_CHECKER}
            className="flex h-44 items-center justify-center rounded-md border border-border p-4"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư qua API có phiên */}
            <img src={signatureUrl} alt="Chữ ký đã lưu" className="max-h-full w-auto object-contain" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Đóng
            </Button>
            <Button type="button" onClick={() => setEditing(true)}>
              <PenLine className="size-4" />
              Đổi chữ ký
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function SignatureEditor({
  onCancel,
  onSaved,
  onUnauthorized,
}: {
  onCancel: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
}) {
  const uploadRef = useRef<SignatureUploadHandle>(null);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const png = await uploadRef.current?.toBlob();
    if (!png) return setError("Bạn chưa chọn ảnh chữ ký.");
    const body = new FormData();
    body.set("signature", png, "signature.png");
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/signature", { method: "PUT", body });
      if (res.status === 401) return onUnauthorized();
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        return setError(data?.message ?? "Không lưu được chữ ký");
      }
      onSaved();
    } catch {
      setError("Không kết nối được máy chủ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4">
      <SignatureUpload ref={uploadRef} onReadyChange={setReady} onError={setError} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="button" disabled={!ready || saving} onClick={save}>
          {saving && <Loader2 className="size-4 animate-spin" />}
          Lưu chữ ký
        </Button>
      </div>
    </div>
  );
}
