"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  Clock,
  Eye,
  Heart,
  MessageCircle,
  Share2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import {
  DIAS_TRAFICO,
  formatearDuracion,
  type TraficoNegocio,
} from "@/lib/trafico";
import { consultarTraficoNegocio } from "@/lib/traficoNube";

/**
 * Analítica anónima de una cuenta en la ficha de Superadmin (Fase 108).
 * Una sola RPC; incluye cuenta, catálogo, plan, Founder, GADU y métricas.
 */
export function CatalogoAnaliticaNegocio({
  negocioId,
}: {
  negocioId: string;
}) {
  const [dias, setDias] = useState<string>("30");
  const [datos, setDatos] = useState<TraficoNegocio | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sinSql, setSinSql] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let activo = true;
    setCargando(true);
    setError("");

    void consultarTraficoNegocio(negocioId, Number(dias)).then((resultado) => {
      if (!activo) return;
      setCargando(false);
      if (resultado.ok) {
        setSinSql(false);
        setDatos(resultado.trafico);
        return;
      }
      setSinSql(Boolean(resultado.sinSql));
      if (!resultado.sinSql) setError(resultado.error);
    });

    return () => {
      activo = false;
    };
  }, [dias, negocioId]);

  return (
    <Card>
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-h2 text-ink">Analítica del catálogo</h2>
            <p className="mt-1 text-sm text-ink-2">
              Visitas, tiempo, guardados y compartidos anónimos.
            </p>
          </div>
          <Segmented
            value={dias}
            onChange={setDias}
            ariaLabel="Período de analítica del negocio"
            options={DIAS_TRAFICO.map((valor) => ({
              value: String(valor),
              label: `${valor} días`,
            }))}
          />
        </div>

        {sinSql ? (
          <p className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            Falta aplicar la Fase 108 (
            <code className="rounded bg-paper/60 px-1 text-xs">
              supabase/sql/fase108-analitica-catalogo.sql
            </code>
            ).
          </p>
        ) : error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : cargando && !datos ? (
          <p className="text-sm text-ink-3">Cargando analítica…</p>
        ) : datos ? (
          <Contenido datos={datos} />
        ) : (
          <p className="text-sm text-ink-3">Sin datos de catálogo.</p>
        )}
      </div>
    </Card>
  );
}

function Contenido({ datos }: { datos: TraficoNegocio }) {
  const { negocio, topProductos, topHoras, serie } = datos;
  const { metricas, plan, productos, gadu, redes } = negocio;

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3">
        <MiniKpi icono={Eye} etiqueta="Visitas" valor={metricas.visitas} />
        <MiniKpi
          icono={Clock}
          etiqueta="Tiempo prom."
          valor={formatearDuracion(metricas.promedioSegundos)}
        />
        <MiniKpi icono={BarChart3} etiqueta="Vistas" valor={metricas.vistas} />
        <MiniKpi icono={Heart} etiqueta="Guardados" valor={metricas.guardados} />
        <MiniKpi
          icono={Share2}
          etiqueta="Compartidos"
          valor={metricas.compartidos}
        />
        <MiniKpi
          icono={MessageCircle}
          etiqueta="WhatsApp"
          valor={metricas.whatsapp}
        />
      </div>

      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <Dato etiqueta="Correo" valor={negocio.dueno.email} />
        <Dato etiqueta="Teléfono" valor={negocio.dueno.telefono} />
        <Dato etiqueta="Plan" valor={plan.esLifetime ? "Founder" : plan.nombre} />
        <Dato etiqueta="Estado" valor={plan.estado} />
        <Dato
          etiqueta="Productos"
          valor={`${productos.publicados} publicados / ${productos.cargados} cargados`}
        />
        <Dato
          etiqueta="GADU"
          valor={gadu ? `${gadu.codigo} · ${gadu.activo ? "activo" : "consumido"}` : "—"}
        />
        <Dato
          etiqueta="Redes"
          valor={
            [redes.instagram, redes.facebook, redes.tiktok]
              .filter(Boolean)
              .join(" · ") || "—"
          }
        />
        <Dato
          etiqueta="Sesiones medidas"
          valor={metricas.sesionesTiempo.toLocaleString("es-AR")}
        />
      </div>

      {topHoras.length > 0 ? (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
            Horas pico
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {topHoras.map((hora) => (
              <Badge key={hora.hora} tone="neutral">
                {String(hora.hora).padStart(2, "0")}:00 ·{" "}
                {hora.visitas.toLocaleString("es-AR")}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}

      {serie.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-2">
            Ver serie diaria ({serie.length} días)
          </summary>
          <div className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1">
            {serie.map((punto) => (
              <div
                key={punto.dia}
                className="flex items-center justify-between gap-2 text-xs text-ink-2"
              >
                <span>{punto.dia}</span>
                <span className="tabular">
                  {punto.visitas} visitas ·{" "}
                  {formatearDuracion(punto.promedioSegundos)}
                </span>
              </div>
            ))}
          </div>
        </details>
      ) : null}

      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
          Productos más vistos
        </p>
        {topProductos.length === 0 ? (
          <p className="mt-1 text-sm text-ink-3">Sin vistas de producto todavía.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {topProductos.map((producto) => (
              <li
                key={producto.productoId}
                className="flex items-center gap-2 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 truncate text-ink">
                  {producto.nombre}
                </span>
                <span className="shrink-0 text-xs tabular text-ink-2">
                  {producto.vistas} vistas · {producto.guardados} guardados ·{" "}
                  {producto.compartidos} compartidos
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function MiniKpi({
  icono: Icono,
  etiqueta,
  valor,
}: {
  icono: typeof Eye;
  etiqueta: string;
  valor: number | string;
}) {
  return (
    <div className="rounded-md border border-line bg-paper/60 px-3 py-2">
      <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-3">
        <Icono aria-hidden="true" className="h-3 w-3" />
        {etiqueta}
      </p>
      <p className="tabular mt-1 text-lg text-ink">
        {typeof valor === "number" ? valor.toLocaleString("es-AR") : valor}
      </p>
    </div>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string | null }) {
  return (
    <div className="rounded-md border border-line bg-surface-2/40 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-3">
        {etiqueta}
      </p>
      <p className="mt-0.5 truncate text-ink-2">{valor || "—"}</p>
    </div>
  );
}
