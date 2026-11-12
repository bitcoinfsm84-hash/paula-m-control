import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type EmptyStateTone = "default" | "accent" | "amber" | "danger";

const stampTones: Record<EmptyStateTone, string> = {
  default: "text-accent",
  accent: "text-accent",
  amber: "text-amber",
  danger: "text-danger",
};

const iconFrameTones: Record<EmptyStateTone, string> = {
  default: "text-ink-3",
  accent: "text-accent",
  amber: "text-amber",
  danger: "text-danger",
};

export interface EmptyStateProps {
  /** Icono de línea (lucide). Sin icono se dibuja la libreta vacía propia. */
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  tone?: EmptyStateTone;
  className?: string;
}

/** Página de libreta sellada: ilustración SVG propia, trazo de línea. */
function LibretaIllustration({ tone }: { tone: EmptyStateTone }) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className="h-24 w-24"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect
        x="29.5"
        y="15.5"
        width="61"
        height="89"
        rx="7"
        className="stroke-line-strong"
        strokeWidth="1.5"
      />
      <path
        d="M29.5 31.5h61"
        className="stroke-line"
        strokeWidth="1.5"
      />
      <path
        d="M42 46h30M42 58h36M42 70h20"
        className="stroke-line-strong"
        strokeWidth="1.5"
      />
      <g
        className={cn("stroke-current", stampTones[tone])}
        transform="rotate(-3 68.5 88)"
      >
        <rect
          x="55"
          y="80"
          width="27"
          height="16"
          rx="2.5"
          strokeWidth="1.5"
        />
        <path d="M60.5 88l3 3 6-7" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  tone = "default",
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-4 py-10 text-center",
        className,
      )}
    >
      {Icon ? (
        <span
          className={cn(
            "mb-4 inline-flex h-16 w-16 items-center justify-center rounded-lg border border-line bg-surface",
            iconFrameTones[tone],
          )}
        >
          <Icon aria-hidden="true" className="h-7 w-7" />
        </span>
      ) : (
        <span className="mb-3 text-ink-3">
          <LibretaIllustration tone={tone} />
        </span>
      )}

      <h2 className="font-display text-title text-ink">{title}</h2>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm text-ink-2">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
