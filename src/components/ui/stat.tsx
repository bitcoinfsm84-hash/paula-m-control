import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatTone = "default" | "accent" | "amber" | "danger";

const valueTones: Record<StatTone, string> = {
  default: "text-ink",
  accent: "text-accent",
  amber: "text-amber",
  danger: "text-danger",
};

const iconTones: Record<StatTone, string> = {
  default: "text-ink-3",
  accent: "text-accent",
  amber: "text-amber",
  danger: "text-danger",
};

export interface StatProps {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  className?: string;
}

/**
 * Cifra con micro-etiqueta. Bloque sin borde: se compone dentro de `Card`,
 * paneles o grids de balance. La cifra va en serif y números tabulares.
 */
export function Stat({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  className,
}: StatProps) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 border-t border-line pt-3",
        className,
      )}
    >
      <div className="min-w-0">
        <p className="eyebrow">{label}</p>
        <p className={cn("amount mt-1.5 text-title", valueTones[tone])}>{value}</p>
        {hint ? <p className="mt-1 text-sm text-ink-2">{hint}</p> : null}
      </div>
      {Icon ? (
        <Icon
          aria-hidden="true"
          className={cn("mt-1 h-[18px] w-[18px] shrink-0", iconTones[tone])}
        />
      ) : null}
    </div>
  );
}
