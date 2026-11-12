import * as React from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "accent" | "amber" | "danger" | "outline";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "bg-surface-2 text-ink-2",
  accent: "bg-accent-soft text-accent",
  amber: "bg-amber-soft text-amber",
  danger: "bg-danger-soft text-danger",
  outline: "border border-line-strong bg-transparent text-ink-2",
};

const stampTones: Record<BadgeTone, string> = {
  neutral: "stamp-muted",
  accent: "stamp-accent",
  amber: "stamp-amber",
  danger: "stamp-danger",
  outline: "text-ink-2",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Convierte el badge en el sello de estado de la libreta (borde 1.5px, micro mayúsculas). */
  stamp?: boolean;
  /** Rotación de −1.5°, como un sello de goma sobre el renglón. */
  tilt?: boolean;
}

export function Badge({
  className,
  tone = "neutral",
  stamp = false,
  tilt = false,
  ...props
}: BadgeProps) {
  if (stamp) {
    return (
      <span
        className={cn(
          "stamp font-sans",
          stampTones[tone],
          tilt && "stamp-tilt",
          className,
        )}
        {...props}
      />
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-xs px-1.5 py-0.5 text-micro font-semibold uppercase leading-none tracking-[0.1em]",
        badgeTones[tone],
        className,
      )}
      {...props}
    />
  );
}
