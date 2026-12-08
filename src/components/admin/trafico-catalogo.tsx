"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  Clock,
  Eye,
  Heart,
  MessageCircle,
  MousePointerClick,
  Share2,
  ShoppingBag,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { formatDateShort, formatMoney } from "@/lib/format";
import {
  DIAS_TRAFICO,
  etiquetaDia,
  formatearDuracion,
  formatearTasa,
  maximoSerie,
  parseTraficoAdmin,
  resumenEmbudo,
  type TraficoAdmin,
} from "@/lib/trafico";
import { consultarTraficoAdmin } from "@/lib/traficoNube";
import { cn } from "@/lib/utils";

/**
 * Tráfico del catálogo (Fase 83) para la dueña.
 *
 * Señales anónimas y agregadas: visitas, vistas de producto y clics de
 * WhatsApp/compartir. No es caja ni balance: sólo interés del catálogo.
 */
export function TraficoCatalogo() {
  const [dias, setDias] = useState<string>("30");
  const [trafico, setTrafico] = useState<TraficoAdmin | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sinSql, setSinSql] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let activo = true;
    setCargando(true);
    setError("");

    void consultarTraficoAdmin(Number(dias)).then((resultado) => {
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

  if (sinSql) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Falta aplicar la Fase 83"
        description="Corré supabase/sql/fase83-trafico-catalogo.sql para ver visitas, vistas y clics del catálogo."
        tone="amber"
      />
    );
  }

  if (error) {
    return (
      <Card className="p-4 text-sm text-danger" role="alert">
        {error}
      </Card>
    );
  }

  if (cargando && !trafico) {
    return (
      <Card className="px-4 py-10 text-center text-sm text-ink-3">
        Cargando tráfico del catálogo…
      </Card>
    );
  }

  const datos = trafico ?? parseTraficoAdmin({ dias: Number(dias) });

  if (!datos) {
    return (
      <Card className="px-4 py-10 text-center text-sm text-ink-3">
        Todavía no hay datos de tráfico.
      </Card>
    );
  }

  const { totales, serie, topProductos } = datos;
  const embudo = resumenEmbudo(totales);
  const topeVisitas = Math.max(1, maximoSerie(serie, "visitas"));
  const sinActividad =
    totales.visitas === 0 &&
    totales.vistasProducto === 0 &&
    totales.clicsWhatsapp === 0 &&
    totales.clicsCompartir === 0 &&
    totales.guardados === 0 &&
    totales.sesionesTiempo === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-h2 text-ink">Tráfico del catálogo</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Visitas y clics anónimos del catálogo público. No incluye datos del
            visitante ni movimientos de caja.
          </p>
        </div>
        <Segmented
          value={dias}
          onChange={setDias}
          ariaLabel="Período de tráfico"
          options={DIAS_TRAFICO.map((valor) => ({
            value: String(valor),
            label: `Últimos ${valor} días`,
          }))}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <TarjetaKpi
          icono={Eye}
          etiqueta="Visitas / sesiones"
          valor={totales.visitas}
          detalle={`${embudo.vistasPorVisita.toLocaleString("es-AR", {
            maximumFractionDigits: 1,
          })} vistas por visita`}
        />
        <TarjetaKpi
          icono={Clock}
          etiqueta="Tiempo promedio"
          valor={formatearDuracion(totales.promedioSegundos)}
          detalle={`${totales.sesionesTiempo.toLocaleString("es-AR")} sesiones medidas`}
        />
        <TarjetaKpi
          icono={BarChart3}
          etiqueta="Vistas de producto"
          valor={totales.vistasProducto}
          detalle={`${formatearTasa(embudo.clicsPorVista)} pasan a WhatsApp`}
        />
        <TarjetaKpi
          icono={Heart}
          etiqueta="Guardados"
          valor={totales.guardados}
          detalle="Corazones del catálogo en el período"
        />
        <TarjetaKpi
          icono={Share2}
          etiqueta="Compartidos"
          valor={totales.compartidos}
          detalle="Link o producto compartido"
        />
        <TarjetaKpi
          icono={MessageCircle}
          etiqueta="Clics de WhatsApp"
          valor={totales.clicsWhatsapp}
          detalle={`${totales.clicsCompartir.toLocaleString("es-AR")} al compartir`}
        />
        <TarjetaKpi
          icono={ShoppingBag}
          etiqueta="Ventas del período"
          valor={totales.ventas}
          detalle={`${formatearTasa(embudo.ventasPorClic)} de los clics`}
        />
      </div>

      <Card>
        <div className="p-4 md:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-h3 text-ink">Visitas por día</h3>
              <p className="mt-1 text-sm text-ink-2">
                Últimos {datos.dias} días, sin datos personales.
              </p>
            </div>
            <Badge tone="neutral">
              {serie.reduce((suma, punto) => suma + punto.visitas, 0).toLocaleString("es-AR")}{" "}
              visitas
            </Badge>
          </div>

          {sinActividad ? (
            <div className="mt-5 rounded-lg border border-dashed border-line px-4 py-8 text-center">
              <p className="font-semibold text-ink">Todavía no hay visitas registradas.</p>
              <p className="mt-1 text-sm text-ink-2">
                Compartí el link del catálogo para empezar a ver actividad acá.
              </p>
            </div>
          ) : (
            <>
              <div
                className="mt-5 flex h-28 items-end gap-1"
                role="img"
                aria-label={`Visitas por día en los últimos ${datos.dias} días`}
              >
                {serie.map((punto) => (
                  <div
                    key={punto.dia}
                    className="group relative flex-1"
                    title={`${formatDateShort(punto.dia)} · ${punto.visitas} visitas`}
                  >
                    <div
                      className={cn(
                        "w-full rounded-t bg-accent/70 transition group-hover:bg-accent",
                        punto.visitas === 0 && "bg-line",
                      )}
                      style={{
                        height: `${Math.max(
                          punto.visitas === 0 ? 2 : 6,
                          (punto.visitas / topeVisitas) * 100,
                        )}%`,
                      }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[10px] uppercase tracking-[0.08em] text-ink-3">
                <span>{etiquetaDia(serie[0]?.dia ?? "")}</span>
                <span>{etiquetaDia(serie[serie.length - 1]?.dia ?? "")}</span>
              </div>
            </>
          )}
        </div>
      </Card>

      <Card>
        <div className="p-4 md:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-h3 text-ink">Horas de mayor actividad</h3>
              <p className="mt-1 text-sm text-ink-2">
                Distribución horaria de las visitas del período.
              </p>
            </div>
            <Clock aria-hidden="true" className="h-4 w-4 text-ink-3" />
          </div>

          {datos.topHoras.length === 0 ? (
            <p className="mt-5 rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-ink-2">
              Todavía no hay visitas por hora.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {datos.topHoras.map((hora) => {
                const tope = Math.max(
                  1,
                  ...datos.topHoras.map((fila) => fila.visitas),
                );
                return (
                  <li key={hora.hora} className="flex items-center gap-3">
                    <span className="w-10 shrink-0 text-xs font-semibold tabular text-ink-2">
                      {String(hora.hora).padStart(2, "0")}:00
                    </span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <span
                        className="block h-full rounded-full bg-accent/75"
                        style={{ width: `${(hora.visitas / tope) * 100}%` }}
                      />
                    </span>
                    <span className="w-16 shrink-0 text-right text-xs tabular text-ink-3">
                      {hora.visitas.toLocaleString("es-AR")} visitas
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="p-4 md:p-5">
            <h3 className="text-h3 text-ink">Embudo</h3>
            <p className="mt-1 text-sm text-ink-2">
              Del catálogo a la venta, con las tasas del período.
            </p>
            <ol className="mt-4 space-y-3">
              <PasoEmbudo
                icono={Eye}
                etiqueta="Visitas"
                valor={totales.visitas}
                tasa={null}
              />
              <PasoEmbudo
                icono={BarChart3}
                etiqueta="Vistas de producto"
                valor={totales.vistasProducto}
                tasa={embudo.vistasPorVisita}
                detalle="por visita"
              />
              <PasoEmbudo
                icono={MessageCircle}
                etiqueta="Clics de WhatsApp"
                valor={totales.clicsWhatsapp}
                tasa={embudo.clicsPorVista}
                detalle="por vista"
              />
              <PasoEmbudo
                icono={ShoppingBag}
                etiqueta="Ventas"
                valor={totales.ventas}
                tasa={embudo.ventasPorClic}
                detalle="por clic"
              />
            </ol>
          </div>
        </Card>

        <Card>
          <div className="p-4 md:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-h3 text-ink">Productos más vistos</h3>
                <p className="mt-1 text-sm text-ink-2">
                  Interés real, sin importar si hubo venta.
                </p>
              </div>
              <MousePointerClick aria-hidden="true" className="h-4 w-4 text-ink-3" />
            </div>

            {topProductos.length === 0 ? (
              <p className="mt-5 rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-ink-2">
                Sin vistas de producto todavía.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line">
                {topProductos.map((producto) => (
                  <li key={producto.productoId} className="flex items-center gap-3 py-3">
                    {producto.imagenUrl ? (
                      <img
                        src={producto.imagenUrl}
                        alt=""
                        className="h-10 w-10 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-2 text-xs text-ink-3">
                        {producto.nombre.slice(0, 1)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {producto.nombre}
                      </p>
                      <p className="text-xs text-ink-2">
                        {producto.categoria ?? "Sin categoría"} ·{" "}
                        {formatMoney(producto.precioVenta)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-3">
                        {producto.guardados.toLocaleString("es-AR")} guardados ·{" "}
                        {producto.compartidos.toLocaleString("es-AR")} compartidos ·{" "}
                        {producto.clicsWhatsapp.toLocaleString("es-AR")} WhatsApp
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold tabular text-ink-2">
                      {producto.vistas.toLocaleString("es-AR")} vistas
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function TarjetaKpi({
  icono: Icono,
  etiqueta,
  valor,
  detalle,
}: {
  icono: typeof Eye;
  etiqueta: string;
  valor: number | string;
  detalle: string;
}) {
  return (
    <Card>
      <div className="space-y-2 p-4 md:p-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Icono aria-hidden="true" className="h-4 w-4" />
        </span>
        <p className="text-sm text-ink-3">{etiqueta}</p>
        <p className="amount text-2xl font-bold text-ink tabular">
          {typeof valor === "number"
            ? valor.toLocaleString("es-AR")
            : valor}
        </p>
        <p className="text-xs text-ink-3">{detalle}</p>
      </div>
    </Card>
  );
}

function PasoEmbudo({
  icono: Icono,
  etiqueta,
  valor,
  tasa,
  detalle,
}: {
  icono: typeof Eye;
  etiqueta: string;
  valor: number;
  tasa: number | null;
  detalle?: string;
}) {
  return (
    <li className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-2">
        <Icono aria-hidden="true" className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1 text-sm text-ink">{etiqueta}</span>
      <span className="text-sm font-semibold tabular text-ink">
        {valor.toLocaleString("es-AR")}
      </span>
      {tasa != null ? (
        <span className="w-16 text-right text-xs text-ink-3">
          {formatearTasa(tasa)}
          {detalle ? <span className="hidden sm:inline"> {detalle}</span> : null}
        </span>
      ) : (
        <span className="w-16 text-right text-xs text-ink-3">—</span>
      )}
    </li>
  );
}
