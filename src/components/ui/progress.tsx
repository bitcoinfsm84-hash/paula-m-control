import * as React from "react";
import { cn } from "@/lib/utils";

export type ProgressTone = "accent" | "amber" | "danger";

const barTones: Record<ProgressTone, string> = {
  accent: "bg-accent",
  amber: "bg-amber",
  danger: "bg-danger",
};

const ringTones: Record<ProgressTone, string> = {
  accent: "stroke-accent",
  amber: "stroke-amber",
  danger: "stroke-danger",
};

const ringTextTones: Record<ProgressTone, string> = {
  accent: "text-accent",
  amber: "text-amber",
  danger: "text-danger",
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export interface ProgressBarProps {
  /** 0..1 */
  value: number;
  tone?: ProgressTone;
  className?: string;
  ariaLabel?: string;
}

/** Barra fina de progreso: el renglón del día, no un adorno. */
export function ProgressBar({
  value,
  tone = "accent",
  className,
  ariaLabel = "Progreso",
}: ProgressBarProps) {
  const pct = clamp01(value);

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct * 100)}
      aria-label={ariaLabel}
      className={cn(
        "h-1.5 w-full overflow-hidden rounded-full bg-surface-2",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-[var(--dur)] ease-paper",
          barTones[tone],
        )}
        style={{ width: `${pct * 100}%` }}
      />
    </div>
  );
}

export interface ProgressRingProps {
  /** 0..1 */
  value: number;
  size?: number;
  strokeWidth?: number;
  tone?: ProgressTone;
  /** Contenido central; por defecto el porcentaje. */
  label?: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}

/** Anillo de progreso en SVG (sin librerías): trazo hairline y tinta de acento. */
export function ProgressRing({
  value,
  size = 56,
  strokeWidth = 5,
  tone = "accent",
  label,
  className,
  ariaLabel = "Progreso",
}: ProgressRingProps) {
  const pct = clamp01(value);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * pct;
  const center = size / 2;

  return (
    <span
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct * 100)}
      aria-label={ariaLabel}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        fill="none"
        aria-hidden="true"
        className="-rotate-90"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          className="stroke-line"
        />
        {pct > 0 ? (
          <circle
            cx={center}
            cy={center}
            r={radius}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference - dash}`}
            className={cn(
              "transition-[stroke-dasharray] duration-[var(--dur)] ease-paper",
              ringTones[tone],
            )}
          />
        ) : null}
      </svg>
      <span
        className={cn(
          "tabular absolute inset-0 flex items-center justify-center font-semibold leading-none",
          size >= 64 ? "text-sm" : "text-micro",
          ringTextTones[tone],
        )}
      >
        {label ?? `${Math.round(pct * 100)}%`}
      </span>
    </span>
  );
}
