"use client";

import { useState } from "react";
import { AlertTriangle, FlaskConical, RefreshCw, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { EstadoTasas } from "@/components/cotizacion/estado-tasas";
import { useCotizacionPanel } from "@/components/cotizacion/use-cotizacion-panel";
import { formatDateShort } from "@/lib/format";
import {
  MONEDAS_CONFIG,
  etiquetaMoneda,
  formatearMoneda,
  type Moneda,
} from "@/lib/monedas";
import { MONEDAS_TASAS } from "@/lib/cotizacion";

/**
 * Control de cotizaciones del panel (Fase 89).
 *
 * Muestra el dólar blue y las tasas LATAM que usan los editores de planes, con
 * su fuente, fecha y estado de respaldo. Permite **forzar** una actualización
 * (1 request al proxy cacheado) y **simular** un blue para probar escenarios.
 *
 * Es sólo referencia: no guarda nada en Supabase y no modifica los precios.
 */

function fecha(iso: string | null): string {
  if (!iso) return "sin fecha";
  const valor = new Date(iso);
  if (Number.isNaN(valor.getTime())) return "sin fecha";
  return formatDateShort(valor.toISOString());
}

function inverso(valor: number): string {
  if (!Number.isFinite(valor) || valor <= 0) return "—";
  return (1 / valor).toLocaleString("es-AR", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

export function CotizacionesCard() {
  const { toast } = useToast();
  const {
    cotizacion,
    original,
    override,
    simulado,
    cargando,
    actualizando,
    actualizar,
    simular,
  } = useCotizacionPanel();
  const [borradorSimulacion, setBorradorSimulacion] = useState("");

  const aplicarSimulacion = () => {
    const valor = Number(borradorSimulacion.replace(",", "."));
    if (!Number.isFinite(valor) || valor <= 0) {
      toast({
        title: "Blue inválido",
        description: "Poné un número mayor a 0.",
        tone: "error",
      });
      return;
    }
    simular(valor);
    setBorradorSimulacion("");
    toast({
      title: "Simulación activa",
      description: `Se usa $ ${valor} por USD. El guardado de planes queda bloqueado.`,
      tone: "info",
    });
  };

  const quitarSimulacion = () => {
    simular(null);
    setBorradorSimulacion("");
    toast({ title: "Simulación desactivada", tone: "success" });
  };

  return (
    <Card>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-h2 text-ink">Cotizaciones</h2>
              {simulado ? (
                <Badge tone="amber" className="border border-amber/40">
                  <FlaskConical aria-hidden="true" className="h-3 w-3" />
                  SIMULADO
                </Badge>
              ) : (
                <Badge tone={original.stale ? "amber" : "accent"}>
                  {original.stale ? "Respaldo" : "En vivo"}
                </Badge>
              )}
            </div>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">
              Referencia del panel para editar planes en USD. No se guarda en
              Supabase ni cambia los precios cobrados.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <EstadoTasas cotizacion={original} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void actualizar()}
              loading={actualizando}
              iconLeft={<RefreshCw className="h-4 w-4" />}
            >
              Actualizar ahora
            </Button>
          </div>
        </div>

        {original.stale ? (
          <p className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-amber"
            />
            <span>
              No se pudo leer la cotización real: se usa el respaldo de{" "}
              {formatearMoneda(original.arsPorUsd, "ARS")} por USD. Los editores
              de planes en USD quedan bloqueados hasta actualizar.
            </span>
          </p>
        ) : null}

        {/* Dólar blue */}
        <div className="rounded-lg border border-line bg-surface-2/30 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
                Dólar blue (venta)
              </p>
              <p className="mt-1 font-display text-h2 text-ink">
                {formatearMoneda(cotizacion.arsPorUsd, "ARS")}
                <span className="ml-1.5 text-xs font-normal text-ink-3">
                  por 1 USD
                </span>
              </p>
            </div>
            <div className="text-right text-xs text-ink-2">
              <p>
                Fuente:{" "}
                <span className="font-semibold text-ink-2">
                  {cotizacion.fuente}
                </span>
              </p>
              <p>Actualizado: {fecha(cotizacion.actualizadoEn)}</p>
            </div>
          </div>
        </div>

        {/* Tasas LATAM */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-[0.1em] text-ink-3">
                <th className="py-2 pr-3 font-semibold">Moneda</th>
                <th className="py-2 pr-3 font-semibold">Unidades por USD</th>
                <th className="py-2 pr-3 font-semibold">1 unidad = US$</th>
                <th className="py-2 font-semibold">Fuente</th>
              </tr>
            </thead>
            <tbody>
              {MONEDAS_TASAS.map((moneda) => {
                const tasa = cotizacion.tasas[moneda];
                const disponible = Number.isFinite(tasa) && (tasa ?? 0) > 0;
                return (
                  <tr key={moneda} className="border-b border-line/60 last:border-0">
                    <td className="py-2 pr-3">
                      <span className="font-semibold text-ink">{moneda}</span>{" "}
                      <span className="text-xs text-ink-3">
                        {etiquetaMoneda(moneda as Moneda)}
                      </span>
                    </td>
                    <td className="py-2 pr-3 tabular text-ink-2">
                      {disponible
                        ? (tasa as number).toLocaleString("es-AR", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 4,
                          })
                        : "respaldo"}
                    </td>
                    <td className="py-2 pr-3 tabular text-ink-2">
                      {disponible ? inverso(tasa as number) : "—"}
                    </td>
                    <td className="py-2 text-xs text-ink-3">
                      {disponible ? cotizacion.fuenteTasas : "constante"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-ink-3">
          Tasas actualizadas: {fecha(cotizacion.actualizadoTasasEn)} · el
          reproductor de precios usa estas tasas para las equivalencias en{" "}
          {MONEDAS_TASAS.map((moneda) => MONEDAS_CONFIG[moneda].simbolo).join(
            " · ",
          )}
          .
        </p>

        {/* Simulación */}
        <div className="rounded-lg border border-line p-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[180px] flex-1">
              <label
                htmlFor="simular-blue"
                className="text-sm font-medium text-ink-2"
              >
                Simular dólar blue
                {simulado && override ? (
                  <span className="ml-1.5 text-xs text-amber">
                    (activo: {formatearMoneda(override, "ARS")})
                  </span>
                ) : null}
              </label>
              <Input
                id="simular-blue"
                type="number"
                min="1"
                step="0.01"
                inputMode="decimal"
                value={borradorSimulacion}
                onChange={(evento) => setBorradorSimulacion(evento.target.value)}
                placeholder="Ej. 1800"
                className="mt-1"
              />
            </div>
            <Button variant="outline" size="sm" onClick={aplicarSimulacion}>
              Simular
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={quitarSimulacion}
              disabled={!simulado}
              iconLeft={<Trash2 className="h-4 w-4" />}
            >
              Quitar
            </Button>
          </div>
          <p className="mt-2 text-xs text-ink-3">
            Se guarda sólo en este dispositivo y bloquea el guardado de planes
            mientras esté activo. No toca Supabase ni la cotización real.
          </p>
        </div>

        {cargando ? (
          <p className="text-xs text-ink-3">Leyendo cotización…</p>
        ) : null}
      </div>
    </Card>
  );
}
