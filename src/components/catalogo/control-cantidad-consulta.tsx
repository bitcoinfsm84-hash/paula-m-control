"use client";

import { Minus, Plus, ShoppingBag } from "lucide-react";

import type { ProductoCatalogo } from "@/lib/catalogo";
import { estadoControlCantidad } from "@/lib/controlCantidad";
import { cn } from "@/lib/utils";

/**
 * Único control rápido de cantidad para tarjetas y promo relámpago.
 * Sin ícono de basura: al restar de 1 a 0 el carrito elimina el ítem y este
 * control vuelve automáticamente al botón Agregar.
 */
export function ControlCantidadConsulta({
  producto,
  cantidad,
  onAgregar,
  onRestar,
  className,
  compacto = false,
}: {
  producto: ProductoCatalogo;
  cantidad: number;
  onAgregar: (producto: ProductoCatalogo) => void;
  onRestar: (producto: ProductoCatalogo) => void;
  className?: string;
  /** Variante más baja para la grilla compacta. */
  compacto?: boolean;
}) {
  const estado = estadoControlCantidad(cantidad, producto.stock_actual);

  if (estado.modo === "agregar") {
    return (
      <button
        type="button"
        onClick={() => onAgregar(producto)}
        disabled={!estado.puedeSumar}
        data-control-cantidad="agregar"
        aria-label={`Agregar ${producto.nombre} a la consulta`}
        title="Agregar a la consulta"
        className={cn(
          "focus-ring inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-surface text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50",
          compacto
            ? "ml-auto h-10 w-10 shrink-0"
            : "min-h-[44px] w-full px-2",
          className,
        )}
      >
        {compacto ? (
          <ShoppingBag aria-hidden="true" className="h-4 w-4" strokeWidth={1.9} />
        ) : (
          <>
            <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
            Agregar
          </>
        )}
      </button>
    );
  }

  return (
    <div
      data-control-cantidad="control"
      className={cn("flex items-stretch gap-1", compacto ? "min-h-[36px]" : "min-h-[44px]", className)}
    >
      <button
        type="button"
        onClick={() => onRestar(producto)}
        aria-label={`Restar una unidad de ${producto.nombre}`}
        title="Restar una unidad"
        className="focus-ring inline-flex w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-2 transition hover:border-line-strong hover:bg-surface-2"
      >
        <Minus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      <span className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-md border border-line bg-surface-2/60 px-1 text-center">
        <span className="text-[9px] font-medium leading-tight text-ink-3">
          En la consulta
        </span>
        <span
          className="tabular text-[11px] font-bold leading-tight text-ink"
          aria-live="polite"
          aria-atomic="true"
        >
          {estado.cantidad}
        </span>
      </span>
      <button
        type="button"
        onClick={() => onAgregar(producto)}
        disabled={!estado.puedeSumar}
        aria-label={
          estado.puedeSumar
            ? `Sumar una unidad de ${producto.nombre}`
            : `${producto.nombre} alcanzó el stock disponible`
        }
        title={estado.puedeSumar ? "Sumar una unidad" : "Sin más stock"}
        className="focus-ring inline-flex w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-2 transition hover:border-line-strong hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
