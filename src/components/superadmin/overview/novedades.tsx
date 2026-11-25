"use client";

import Link from "next/link";
import { ArrowUpRight, Inbox, RefreshCw, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { etiquetaAccion } from "@/lib/auditoriaNube";
import { totalNovedades } from "@/lib/novedadesSuperadmin";
import { useNovedadesSuperadmin } from "@/hooks/useNovedadesSuperadmin";

/**
 * Card de novedades del overview (Fase 88).
 *
 * Una sola RPC cacheada 5 min: altas de negocios/usuarios/equipo, leads y los
 * últimos eventos de auditoría. Sin polling.
 */
export function NovedadesSuperadmin({ enabled = true }: { enabled?: boolean }) {
  const { novedades, cargando, error, refrescar } =
    useNovedadesSuperadmin(enabled);
  const total = totalNovedades(novedades);

  if (!enabled) return null;

  return (
    <section
      aria-label="Novedades de la plataforma"
      className="rounded-xl border border-line bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink">Novedades</p>
          <p className="mt-1 text-xs text-ink-3">
            Altas y movimientos de los últimos {novedades.dias} días.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {novedades.leadsPendientes > 0 ? (
            <Link
              href="/superadmin/solicitudes"
              className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft/40 px-2.5 py-1 text-[11px] font-semibold text-accent"
            >
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
              {novedades.leadsPendientes} sin responder
            </Link>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void refrescar()}
            loading={cargando}
            iconLeft={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Actualizar
          </Button>
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-md border border-amber/30 bg-amber-soft/30 px-3 py-2 text-xs text-amber">
          {error} Si persiste, verificá que la Fase 88 esté aplicada en Supabase.
        </p>
      ) : null}

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Negocios", valor: novedades.negocios },
          { label: "Usuarios", valor: novedades.usuarios },
          { label: "Empleadas", valor: novedades.empleadas },
          { label: "Revendedoras", valor: novedades.revendedoras },
          { label: "Leads nuevos", valor: novedades.leadsNuevos },
          { label: "Convertidos", valor: novedades.leadsConvertidos },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-line bg-surface-2/40 px-3 py-2"
          >
            <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
              {item.label}
            </dt>
            <dd className="tabular mt-1 font-display text-xl text-ink">
              {item.valor}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <p className="inline-flex items-center gap-1.5 text-xs text-ink-3">
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          {total} alta{total === 1 ? "" : "s"} en el período
        </p>
        <Link
          href="/superadmin/auditoria"
          className="focus-ring inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:text-ink"
        >
          Ver auditoría
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {novedades.ultimos.length > 0 ? (
        <ul className="mt-3 divide-y divide-line">
          {novedades.ultimos.map((evento) => (
            <li
              key={evento.id}
              className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-xs"
            >
              <span className="min-w-0 truncate text-ink-2">
                <span className="font-semibold text-ink">
                  {etiquetaAccion(evento.accion)}
                </span>
                {evento.entidadEmail ? (
                  <span className="text-ink-3"> · {evento.entidadEmail}</span>
                ) : null}
              </span>
              <span className="text-ink-3">
                {evento.creadoEn ? formatDateTime(evento.creadoEn) : "—"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
