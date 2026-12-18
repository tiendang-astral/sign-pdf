import type { ButtonHTMLAttributes } from "react";

const VARIANTS = {
  default: "bg-primary text-white hover:bg-primary/90",
  outline: "border border-border bg-white hover:bg-zinc-50",
  ghost: "hover:bg-zinc-100",
};

export function Button({
  variant = "default",
  size,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS; size?: "sm" }) {
  const sizing = size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm";
  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 ${sizing} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
