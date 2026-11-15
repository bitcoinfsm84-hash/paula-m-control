"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, ReceiptText, Store, Wallet } from "lucide-react";

import { formatMoney } from "@/lib/format";
import {
  listarActividadReciente,
  type EventoActividad,
  type TipoActividad,
} from "@/lib/actividadNube";
import { formatRelativeShort } from "@/lib/actividadFormato";

const META: Record<
  TipoActividad,
  { icon: typeof Store; clase: string; label: string }
> = {
  negocio: {
    icon: Store,
    clase: "bg-accent-soft text-accent",
    label: "Negocio",
  },
  billetera: {
    icon: Wallet,
    clase: "bg-amber-soft text-amber",
    label: "Billetera",
  },
  venta: {
    icon: ReceiptText,
    clase: "bg-surface-2 text-ink-2",
    label: "Venta",
  },
};

export function ActividadEnVivo() {
  const [eventos, setEventos] = useState<EventoActividad[]>([]);
  const [cargando, setCargando] = useState(true);
  const [sinSql, setSinSql] = useState(false);

  useEffect(() => {
    let activo = true;
    void (async () => {
      const resultado = await listarActividadReciente(6);
      if (!activo) return;
      if (!resultado.ok) {
        setSinSql(resultado.motivo === "sin_sql");
        setCargando(false);
        return;
      }
      setEventos(resultado.eventos);
      setCargando(false);
    })();
    return () => {
      activo = false;
    };
  }, []);

  return (
    <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink">Actividad en vivo</p>
          <p className="mt-1 text-xs text-ink-3">
            Últimos movimientos de la plataforma.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-1 text-[10px] font-medium text-ink-2">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
          En vivo
        </span>
      </div>

      {cargando ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((item) => (
            <div key={item} className="flex gap-3">
              <div className="h-9 w-9 animate-pulse rounded-lg bg-surface-2" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-3 w-1/2 animate-pulse rounded bg-surface-2" />
                <div className="h-2.5 w-3/4 animate-pulse rounded bg-surface-2" />
              </div>
            </div>
          ))}
        </div>
      ) : eventos.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-line px-4 py-7 text-center">
          <p className="text-sm font-medium text-ink">Sin movimientos todavía</p>
          <p className="mt-1 text-xs text-ink-3">
            {sinSql
              ? "Aplicá la Fase 21 para habilitar el feed."
              : "Cuando entre un negocio, una recarga o una venta, va a aparecer acá."}
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {eventos.map((evento) => {
            const meta = META[evento.tipo];
            const Icono = meta.icon;
            return (
              <li key={`${evento.tipo}-${evento.id}`} className="flex items-start gap-3 py-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${meta.clase}`}>
                  <Icono aria-hidden="true" className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-medium text-ink">
                      {evento.titulo}
                    </p>
                    {evento.monto !== null ? (
                      <span className="shrink-0 text-sm font-semibold tabular text-ink">
                        {formatMoney(evento.monto)}
                      </span>
                    ) : (
                      <ArrowUpRight
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-ink-3"
                      />
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-3">
                    <span>{meta.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{evento.detalle}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeShort(evento.fecha)}</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
