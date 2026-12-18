"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/button";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: data.get("username"), password: data.get("password") }),
      });
      if (!res.ok) {
        setError(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "Đăng nhập thất bại");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ");
    } finally {
      setPending(false);
    }
  };

  const input = "h-10 w-full rounded-md border border-border bg-white px-3 text-sm outline-none focus:border-primary";
  return (
    <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-white p-6 shadow-sm">
      <h1 className="text-lg font-semibold">Đăng nhập</h1>
      <label className="block space-y-1.5 text-sm">
        <span>Tên đăng nhập</span>
        <input name="username" autoComplete="username" required maxLength={64} className={input} />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span>Mật khẩu</span>
        <input name="password" type="password" autoComplete="current-password" required maxLength={128} className={input} />
      </label>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Đang đăng nhập..." : "Đăng nhập"}
      </Button>
    </form>
  );
}
