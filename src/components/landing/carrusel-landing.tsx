"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

export interface CarruselLandingProps {
  children: ReactNode;
  /** Nombre accesible del carrusel. */
  label: string;
  className?: string;
}

/**
 * Carrusel horizontal liviano (scroll-snap) para la landing.
 *
 * No usa librerías: el contenedor scrollea con gesto/trackpad y las flechas
 * avanzan un card. Los botones se deshabilitan en los extremos.
 */
export function CarruselLanding({
  children,
  label,
  className,
}: CarruselLandingProps) {
  const pista = useRef<HTMLDivElement>(null);
  const [puedeIzq, setPuedeIzq] = useState(false);
  const [puedeDer, setPuedeDer] = useState(false);

  const actualizar = useCallback(() => {
    const el = pista.current;
    if (!el) return;
    setPuedeIzq(el.scrollLeft > 4);
    setPuedeDer(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    actualizar();
    const el = pista.current;
    if (!el) return;

    el.addEventListener("scroll", actualizar, { passive: true });
    const observador =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(actualizar)
        : null;
    observador?.observe(el);

    return () => {
      el.removeEventListener("scroll", actualizar);
      observador?.disconnect();
    };
  }, [actualizar]);

  const mover = (direccion: -1 | 1) => {
    const el = pista.current;
    if (!el) return;
    const primerCard = el.firstElementChild as HTMLElement | null;
    const ancho = primerCard?.getBoundingClientRect().width ?? el.clientWidth * 0.8;
    el.scrollBy({ left: direccion * (ancho + 12), behavior: "smooth" });
  };

  return (
    <div className={cn("relative min-w-0", className)}>
      <div className="mb-2 flex justify-end gap-1.5">
        <button
          type="button"
          onClick={() => mover(-1)}
          disabled={!puedeIzq}
          aria-label={`${label}: anterior`}
          className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-ink-2 transition-colors hover:bg-surface-2 disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => mover(1)}
          disabled={!puedeDer}
          aria-label={`${label}: siguiente`}
          className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-ink-2 transition-colors hover:bg-surface-2 disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div
        ref={pista}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
    </div>
  );
}
