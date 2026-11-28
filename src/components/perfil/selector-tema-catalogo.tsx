"use client";

import { Check } from "lucide-react";

import { OPCIONES_TEMA_CATALOGO } from "@/lib/puenteCatalogo";
import type { TemaCatalogo } from "@/lib/temaCatalogo";
import { cn } from "@/lib/utils";

/**
 * Selector del tema del catálogo público (Fase 93).
 *
 * Muestra las 12 paletas habilitadas con la misma muestra que el selector de
 * la app: papel de Día a la izquierda, papel de Noche a la derecha y el acento
 * del modo activo en el centro. Los 3 gradientes no aparecen porque el
 * catálogo no los admite.
 */
export function SelectorTemaCatalogo({
  value,
  onChange,
  className,
}: {
  value: TemaCatalogo;
  onChange: (tema: TemaCatalogo) => void;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Tema del catálogo público"
      className={cn("grid grid-cols-3 gap-2 sm:grid-cols-4", className)}
    >
      {OPCIONES_TEMA_CATALOGO.map((opcion) => {
        const activo = opcion.id === value;
        const muestra = `linear-gradient(to right, ${opcion.paper} 0 50%, ${opcion.paperDark} 50% 100%)`;

        return (
          <button
            key={opcion.id}
            type="button"
            role="radio"
            aria-checked={activo}
            aria-label={`${opcion.label}. ${opcion.descripcion}`}
            title={opcion.descripcion}
            onClick={() => onChange(opcion.id)}
            className={cn(
              "focus-ring relative flex min-h-[68px] flex-col items-center justify-start gap-1.5 rounded-md border px-1 py-2 transition-colors duration-[var(--dur)] ease-paper",
              activo
                ? "border-accent bg-accent-soft/60"
                : "border-line bg-surface hover:bg-surface-2/70",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border",
                activo ? "border-accent/60" : "border-line",
              )}
              style={{ backgroundImage: muestra }}
            >
              <span
                className="h-3 w-3 rounded-full ring-1 ring-black/10"
                style={{ backgroundColor: opcion.accent }}
              />
            </span>

            <span
              className={cn(
                "w-full truncate text-center text-[11px] leading-tight",
                activo ? "font-semibold text-accent" : "text-ink-2",
              )}
            >
              {opcion.label}
            </span>

            {activo ? (
              <Check
                aria-hidden="true"
                className="absolute right-1 top-1 h-3.5 w-3.5 rounded-full bg-surface text-accent"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
