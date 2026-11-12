import * as React from "react";
import { cn } from "@/lib/utils";

export type AvatarSize = "sm" | "md" | "lg" | number;

const sizePresets: Record<"sm" | "md" | "lg", number> = {
  sm: 32,
  md: 40,
  lg: 52,
};

function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (parts.length === 0) return "?";
  return parts.map((part) => part.charAt(0).toUpperCase()).join("");
}

export interface AvatarProps {
  name: string;
  size?: AvatarSize;
  className?: string;
}

/**
 * Monograma de iniciales sobre `accent-soft`: cuadrado de sello, no un círculo
 * genérico. Decorativo (el nombre siempre aparece al lado).
 */
export function Avatar({ name, size = "md", className }: AvatarProps) {
  const pixels = typeof size === "number" ? size : sizePresets[size];
  const fontSize = Math.max(10, Math.round(pixels * 0.36));

  return (
    <span
      aria-hidden="true"
      style={{ width: pixels, height: pixels, fontSize }}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-md border border-accent/25 bg-accent-soft font-display font-semibold leading-none tracking-tight text-accent",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
