"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Eye, FileText, FileUp, History, Loader2, LogOut, PenLine, Signature, Upload } from "lucide-react";
import { Button } from "@/components/button";
import { Modal } from "@/components/modal";
import type { SignatureRect } from "@/lib/pdf-sign";
import { PdfPreview } from "./pdf-preview";
import { SignatureAreaStep } from "./signature-area-step";
import { SignatureModal } from "./signature-editor";

const MAX_PDF_BYTES = 10 * 1024 * 1024;

interface SignedFile {
  name: string;
  blob: Blob;
  url: string;
  at: Date;
}

const messageOf = async (res: Response) =>
  ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "Có lỗi xảy ra";

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function download(file: SignedFile) {
  const a = document.createElement("a");
  a.href = file.url;
  a.download = file.name;
  a.click();
}

export function SignWorkspace({ username, hasSignature }: { username: string; hasSignature: boolean }) {
  const router = useRouter();
  const pdfInput = useRef<HTMLInputElement>(null);
  const [sigVersion, setSigVersion] = useState(hasSignature ? Date.now() : 0);
  const [pdf, setPdf] = useState<File | null>(null);
  const [area, setArea] = useState<SignatureRect | null>(null);
  const [signing, setSigning] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Chỉ giữ trong bộ nhớ trang: ký thêm vẫn còn file cũ, đóng/tải lại trang thì mất.
  const [signed, setSigned] = useState<SignedFile[]>([]);
  const [modal, setModal] = useState<"signature" | "history" | null>(null);
  const [preview, setPreview] = useState<SignedFile | null>(null);

  // Thu hồi blob khi rời trang (đăng xuất là chuyển trang mềm, không tự giải phóng).
  const signedRef = useRef(signed);
  signedRef.current = signed;
  useEffect(() => () => signedRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  const signatureUrl = sigVersion ? `/api/signature?v=${sigVersion}` : null;

  const toLogin = () => router.replace("/login");

  const choosePdf = (file: File | undefined) => {
    if (pdfInput.current) pdfInput.current.value = "";
    if (!file) return;
    // Một số hệ điều hành thả file với MIME rỗng; server vẫn kiểm magic bytes.
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return setError("Chỉ nhận file PDF");
    if (file.size > MAX_PDF_BYTES) return setError("File PDF tối đa 10 MB");
    setError(null);
    setArea(null);
    setPdf(file);
  };

  const submit = async () => {
    if (!pdf || !area) return;
    const body = new FormData();
    body.set("pdf", pdf);
    body.set("rect", JSON.stringify(area));
    setSigning(true);
    setError(null);
    try {
      const res = await fetch("/api/sign", { method: "POST", body });
      if (res.status === 401) return toLogin();
      if (!res.ok) return setError(await messageOf(res));
      const blob = await res.blob();
      const file = {
        name: pdf.name.replace(/\.pdf$/i, "") + "-signed.pdf",
        blob,
        url: URL.createObjectURL(blob),
        at: new Date(),
      };
      setSigned((list) => [file, ...list]);
      setPreview(file);
      setPdf(null);
      setArea(null);
    } catch {
      setError("Không kết nối được máy chủ");
    } finally {
      setSigning(false);
    }
  };

  const logout = async () => {
    await fetch("/api/logout", { method: "POST" }).catch(() => null);
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <Signature className="size-5 text-primary" />
          Ký PDF
        </h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setModal("signature")}>
            <PenLine className="size-4" />
            Chữ ký
          </Button>
          <Button variant="outline" size="sm" onClick={() => setModal("history")}>
            <History className="size-4" />
            Lịch sử ký
            {signed.length > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 text-white">{signed.length}</span>
            )}
          </Button>
          <span className="mx-1 hidden text-sm text-muted-foreground sm:inline">{username}</span>
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut className="size-4" />
            Đăng xuất
          </Button>
        </div>
      </header>

      {!signatureUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>Bạn chưa có chữ ký. Tải ảnh chữ ký trước khi ký file.</span>
          <Button size="sm" onClick={() => setModal("signature")}>
            <Upload className="size-4" />
            Tải chữ ký
          </Button>
        </div>
      )}

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-destructive">{error}</p>}

      <input
        ref={pdfInput}
        type="file"
        accept="application/pdf"
        hidden
        onChange={(e) => choosePdf(e.target.files?.[0])}
      />

      {!pdf ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            choosePdf(e.dataTransfer.files?.[0]);
          }}
          className={`flex flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed bg-white px-6 py-16 text-center transition-colors ${
            dragOver ? "border-primary bg-blue-50" : "border-input"
          }`}
        >
          <div className="flex size-14 items-center justify-center rounded-full bg-blue-50 text-primary">
            <FileUp className="size-7" />
          </div>
          <div className="space-y-1">
            <p className="font-medium">Kéo thả file PDF vào đây</p>
            <p className="text-sm text-muted-foreground">hoặc chọn từ máy — tối đa 10 MB</p>
          </div>
          <Button onClick={() => pdfInput.current?.click()}>
            <Upload className="size-4" />
            Chọn file PDF
          </Button>
        </div>
      ) : (
        <section className="space-y-3 rounded-xl border border-border bg-white p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
              <FileText className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{pdf.name}</p>
              <p className="text-xs text-muted-foreground">{formatSize(pdf.size)}</p>
            </div>
            <Button variant="outline" size="sm" disabled={signing} onClick={() => pdfInput.current?.click()}>
              <FileUp className="size-4" />
              Đổi file
            </Button>
          </div>

          <SignatureAreaStep file={pdf} value={area} onChange={setArea} signatureUrl={signatureUrl ?? undefined} />

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button variant="outline" disabled={signing} onClick={() => setPdf(null)}>
              Huỷ
            </Button>
            <Button disabled={!area || !signatureUrl || signing} onClick={submit}>
              {signing ? <Loader2 className="size-4 animate-spin" /> : <Signature className="size-4" />}
              Ký file
            </Button>
          </div>
        </section>
      )}

      {modal === "signature" && (
        <SignatureModal
          signatureUrl={signatureUrl}
          onClose={() => setModal(null)}
          onSaved={() => setSigVersion(Date.now())}
          onUnauthorized={toLogin}
        />
      )}

      {modal === "history" && (
        <Modal title="Lịch sử ký" onClose={() => setModal(null)}>
          {signed.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Chưa ký file nào trong phiên này.</p>
          ) : (
            <ul className="divide-y divide-border">
              {signed.map((f) => (
                <li key={f.url} className="flex items-center gap-3 py-2.5">
                  <FileText className="size-5 shrink-0 text-red-600" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{f.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {f.at.toLocaleTimeString("vi-VN")} · {formatSize(f.blob.size)}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" aria-label="Xem" onClick={() => setPreview(f)}>
                    <Eye className="size-4" />
                  </Button>
                  <Button variant="outline" size="sm" aria-label="Tải về" onClick={() => download(f)}>
                    <Download className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {preview && (
        <Modal
          title={preview.name}
          onClose={() => setPreview(null)}
          wide
          actions={
            <Button size="sm" onClick={() => download(preview)}>
              <Download className="size-4" />
              Tải về
            </Button>
          }
        >
          <PdfPreview data={preview.blob} />
        </Modal>
      )}
    </div>
  );
}
