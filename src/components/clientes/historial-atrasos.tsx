"use client";

import { History } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { formatDateShort } from "@/lib/format";
import {
  calcularHistorialAtrasos,
  type CalificacionAtraso,
} from "@/lib/historialAtrasos";
import type { Cuota } from "@/types/models";

function tono(calificacion: CalificacionAtraso) {
  if (calificacion === "al-dia") return "accent" as const;
  if (calificacion === "ocasional") return "amber" as const;
  if (calificacion === "recurrente") return "danger" as const;
  return "neutral" as const;
}

/**
 * Resumen transparente para quien cobra. No bloquea ni sanciona: muestra
 * hechos y una calificación orientativa.
 */
export function HistorialAtrasos({
  cuotas,
  hoyISO,
}: {
  cuotas: readonly Cuota[];
  hoyISO: string;
}) {
  const resumen = calcularHistorialAtrasos(cuotas, hoyISO);

  return (
    <section className="surface surface-pad space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <History aria-hidden="true" className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-h3 text-ink">Historial de atrasos</h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Calificación orientativa, basada en cuotas vencidas, pagos tardíos
              y reprogramaciones.
            </p>
          </div>
        </div>
        <Badge tone={tono(resumen.calificacion)} stamp>
          {resumen.etiqueta}
        </Badge>
      </div>

      <p className="text-sm text-ink-2">{resumen.detalle}</p>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-line bg-surface-2/40 px-2 py-2">
          <p className="tabular text-lg font-semibold text-ink">{resumen.vencidas}</p>
          <p className="text-[10px] uppercase tracking-wide text-ink-3">Vencidas</p>
        </div>
        <div className="rounded-lg border border-line bg-surface-2/40 px-2 py-2">
          <p className="tabular text-lg font-semibold text-ink">
            {resumen.reprogramaciones}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-ink-3">
            Reprogramadas
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-2/40 px-2 py-2">
          <p className="tabular text-lg font-semibold text-ink">
            {resumen.pagadasConAtraso}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-ink-3">
            Pagos tardíos
          </p>
        </div>
      </div>

      {resumen.eventos.length > 0 ? (
        <ul className="space-y-2">
          {resumen.eventos.slice(0, 6).map((evento) => (
            <li
              key={evento.id}
              className="rounded-lg border border-line/70 bg-surface px-3 py-2"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-ink">{evento.titulo}</p>
                <p className="text-[10px] uppercase tracking-wide text-ink-3">
                  {formatDateShort(evento.fecha)}
                </p>
              </div>
              <p className="mt-0.5 text-xs text-ink-2">{evento.detalle}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-line px-3 py-3 text-sm text-ink-3">
          Sin atrasos ni reprogramaciones registradas.
        </p>
      )}

      <p className="text-[11px] leading-relaxed text-ink-3">
        Esta calificación no bloquea la cuenta ni reemplaza una conversación con
        la persona. Podés revisar y actualizar los acuerdos cuando cambie la
        situación.
      </p>
    </section>
  );
}
