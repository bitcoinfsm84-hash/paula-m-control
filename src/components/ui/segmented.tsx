"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption {
  value: string;
  label: string;
  count?: number;
}

export interface SegmentedProps {
  value: string;
  onChange: (value: string) => void;
  options: SegmentedOption[];
  className?: string;
  /** Texto accesible del grupo (por defecto "Filtro"). */
  ariaLabel?: string;
}

/**
 * Tabs de libreta: sin pastillas, sin fondo. La sección activa se marca con una
 * barra de tinta de acento y tinta plena; el resto queda en `ink-3`.
 * Semántica de radiogroup con navegación por flechas, Home y End.
 */
export function Segmented({
  value,
  onChange,
  options,
  className,
  ariaLabel = "Filtro",
}: SegmentedProps) {
  const groupRef = React.useRef<HTMLDivElement>(null);
  const activoRef = React.useRef<HTMLButtonElement | null>(null);
  const renderedValue = options.some((option) => option.value === value)
    ? value
    : options[0]?.value;

  // Al cambiar de sección, la pestaña activa se acomoda dentro de la barra:
  // evita que quede cortada contra el borde en pantallas angostas.
  React.useEffect(() => {
    activoRef.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [renderedValue]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    if (options.length === 0) return;
    event.preventDefault();

    const currentIndex = options.findIndex(
      (option) => option.value === renderedValue,
    );
    let nextIndex = currentIndex < 0 ? 0 : currentIndex;
    if (event.key === "ArrowLeft") {
      nextIndex = currentIndex <= 0 ? options.length - 1 : currentIndex - 1;
    } else if (event.key === "ArrowRight") {
      nextIndex =
        currentIndex >= options.length - 1 ? 0 : currentIndex + 1;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = options.length - 1;
    }

    const next = options[nextIndex];
    if (!next) return;
    onChange(next.value);
    const buttons = groupRef.current?.querySelectorAll<HTMLButtonElement>(
      "[data-segmented-item]",
    );
    buttons?.[nextIndex]?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn(
        "no-scrollbar flex items-stretch gap-3 overflow-x-auto scroll-px-2 border-b border-line sm:gap-5",
        className,
      )}
    >
      {options.map((option, index) => {
        const active = option.value === renderedValue;
        const isOnlyKeyboardStop = !options.some(
          (candidate) => candidate.value === renderedValue,
        )
          ? index === 0
          : active;

        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={isOnlyKeyboardStop ? 0 : -1}
            data-segmented-item
            ref={active ? activoRef : undefined}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative flex min-h-[44px] shrink-0 scroll-mx-1 items-center gap-2 whitespace-nowrap border-b-2 pb-2.5 pt-2 text-sm font-semibold transition-colors duration-[var(--dur)] ease-paper focus-ring",
              active
                ? "border-accent text-ink"
                : "border-transparent text-ink-2 hover:text-ink",
            )}
          >
            {option.label}
            {typeof option.count === "number" ? (
              <span
                className={cn(
                  "tabular text-micro font-semibold tracking-[0.08em]",
                  active ? "text-accent" : "text-ink-3",
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
