"use client";

import type { Cotizacion } from "@/lib/cotizacion";
import { cn } from "@/lib/utils";

/**
 * Chip de estado de las tasas LATAM (Fase 87).
 *
 * Muestra si las tasas vienen del proveedor automático o del respaldo, con la
 * fecha de actualización cuando está disponible. Es sólo lectura: la
 * cotización ya viene cacheada por `useCotizacionBlue`.
 */
function fechaCorta(iso: string | null): string | null {
  if (!iso) return null;
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  return fecha.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
  });
}

export function EstadoTasas({
  cotizacion,
  tono = "claro",
  className,
}: {
  cotizacion: Cotizacion;
  tono?: "claro" | "oscuro";
  className?: string;
}) {
  const fecha =
    fechaCorta(cotizacion.actualizadoTasasEn) ??
    fechaCorta(cotizacion.actualizadoEn);
  const respaldo = cotizacion.staleTasas;
  const etiqueta = respaldo ? "Tasas de respaldo" : "Tasas automáticas";

  return (
    <span
      title={
        respaldo
          ? "No se pudo actualizar el tipo de cambio: se usan valores de referencia."
          : `Fuente: ${cotizacion.fuenteTasas}${
              fecha ? ` · actualizado ${fecha}` : ""
            }`
      }
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-semibold",
        respaldo
          ? tono === "oscuro"
            ? "border-amber/40 text-amber"
            : "border-amber/40 bg-amber-soft/30 text-amber"
          : tono === "oscuro"
            ? "border-paper/20 text-paper/60"
            : "border-line text-ink-3",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          respaldo ? "bg-amber" : "bg-accent",
        )}
      />
      {etiqueta}
      {fecha ? <span className="font-normal opacity-80">· {fecha}</span> : null}
    </span>
  );
}
