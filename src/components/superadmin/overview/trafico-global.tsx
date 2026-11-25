"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, BarChart3, Eye, MessageCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import {
  DIAS_TRAFICO,
  formatearTasa,
  maximoSerie,
  resumenEmbudo,
  type TraficoSuperadmin,
} from "@/lib/trafico";
import { consultarTraficoSuperadmin } from "@/lib/traficoNube";
import { cn } from "@/lib/utils";

/**
 * Tráfico global del catálogo (Fase 83) para el Command Center.
 *
 * Contadores agregados de todas las boutiques. Si la Fase 83 no está aplicada,
 * muestra una nota corta y no rompe el overview.
 */
export function TraficoGlobal() {
  const [dias, setDias] = useState<string>("30");
  const [trafico, setTrafico] = useState<TraficoSuperadmin | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sinSql, setSinSql] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let activo = true;
    setCargando(true);
    setError("");

    void consultarTraficoSuperadmin(Number(dias)).then((resultado) => {
      if (!activo) return;
      setCargando(false);
      if (resultado.ok) {
        setSinSql(false);
        setTrafico(resultado.trafico);
        return;
      }
      setSinSql(Boolean(resultado.sinSql));
      if (!resultado.sinSql) setError(resultado.error);
    });

    return () => {
      activo = false;
    };
  }, [dias]);

  return (
    <section
      aria-label="Tráfico global del catálogo"
      className="rounded-xl border border-line bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">
            Tráfico del catálogo · global
          </p>
          <h2 className="mt-1 font-display text-lg text-ink">
            Visitas y clics de todas las boutiques
          </h2>
        </div>
        <Segmented
          value={dias}
          onChange={setDias}
          ariaLabel="Período de tráfico global"
          options={DIAS_TRAFICO.map((valor) => ({
            value: String(valor),
            label: `${valor} días`,
          }))}
        />
      </div>

      {sinSql ? (
        <p className="mt-4 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
          Falta aplicar la Fase 83 (
          <code className="rounded bg-paper/60 px-1 text-xs">
            supabase/sql/fase83-trafico-catalogo.sql
          </code>
          ). Hasta entonces este bloque queda oculto.
        </p>
      ) : error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : cargando && !trafico ? (
        <p className="mt-4 text-sm text-ink-3">Cargando tráfico…</p>
      ) : trafico ? (
        <TraficoContenido trafico={trafico} />
      ) : (
        <p className="mt-4 text-sm text-ink-3">Todavía no hay datos de tráfico.</p>
      )}
    </section>
  );
}

function TraficoContenido({ trafico }: { trafico: TraficoSuperadmin }) {
  const { totales, serie, topNegocios } = trafico;
  const embudo = resumenEmbudo(totales);
  const tope = Math.max(1, maximoSerie(serie, "visitas"));

  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi icono={Eye} etiqueta="Visitas" valor={totales.visitas} />
        <Kpi
          icono={BarChart3}
          etiqueta="Vistas de producto"
          valor={totales.vistasProducto}
        />
        <Kpi
          icono={MessageCircle}
          etiqueta="Clics de WhatsApp"
          valor={totales.clicsWhatsapp}
          detalle={formatearTasa(embudo.clicsPorVista)}
        />
      </div>

      <div
        className="flex h-20 items-end gap-0.5"
        role="img"
        aria-label={`Visitas globales por día en los últimos ${trafico.dias} días`}
      >
        {serie.map((punto) => (
          <div
            key={punto.dia}
            className="flex-1"
            title={`${punto.dia} · ${punto.visitas} visitas`}
          >
            <div
              className={cn(
                "w-full rounded-t bg-accent/60",
                punto.visitas === 0 && "bg-line",
              )}
              style={{
                height: `${Math.max(
                  punto.visitas === 0 ? 2 : 6,
                  (punto.visitas / tope) * 100,
                )}%`,
              }}
            />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-ink-2">
          {topNegocios.length > 0
            ? "Boutiques con más visitas"
            : "Sin negocios con visitas en el período."}
        </p>
        <a
          href="/superadmin/negocios"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "gap-1.5 text-xs",
          )}
        >
          Ver negocios
          <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
        </a>
      </div>

      {topNegocios.length > 0 ? (
        <ul className="divide-y divide-line">
          {topNegocios.slice(0, 5).map((negocio) => (
            <li key={negocio.negocioId} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1 truncate text-sm text-ink">
                {negocio.nombre}
              </span>
              <Badge tone="neutral">
                {negocio.visitas.toLocaleString("es-AR")} visitas
              </Badge>
              <span className="w-20 text-right text-xs tabular text-ink-2">
                {negocio.clics.toLocaleString("es-AR")} clics
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Kpi({
  icono: Icono,
  etiqueta,
  valor,
  detalle,
}: {
  icono: typeof Eye;
  etiqueta: string;
  valor: number;
  detalle?: string;
}) {
  return (
    <div className="rounded-lg border border-line bg-paper/60 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
        <Icono aria-hidden="true" className="h-3.5 w-3.5" />
        {etiqueta}
      </p>
      <p className="tabular mt-1 font-display text-xl text-ink">
        {valor.toLocaleString("es-AR")}
      </p>
      {detalle ? <p className="text-xs text-ink-3">{detalle}</p> : null}
    </div>
  );
}
