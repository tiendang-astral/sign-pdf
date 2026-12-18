"use client";

import { useEffect, useId } from "react";

// Modal chồng nhau (Lịch sử → Xem): Escape chỉ đóng modal trên cùng.
const stack: string[] = [];
import { X } from "lucide-react";

export function Modal({
  title,
  onClose,
  children,
  wide,
  actions,
}: {
  title: string;
  actions?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  useEffect(() => {
    stack.push(id);
    return () => {
      stack.splice(stack.indexOf(id), 1);
    };
  }, [id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && stack.at(-1) === id && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92vh] w-full flex-col rounded-xl bg-white shadow-xl ${wide ? "max-w-4xl" : "max-w-lg"}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="truncate text-sm font-semibold">{title}</h2>
          <div className="flex shrink-0 items-center gap-2">
            {actions}
            <button type="button" aria-label="Đóng" onClick={onClose} className="rounded p-1 hover:bg-zinc-100">
              <X className="size-4" />
            </button>
          </div>
        </div>
        <div className="overflow-auto p-4">{children}</div>
      </div>
    </div>
  );
}
