"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, RefreshCw, RotateCcw, Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatMoney } from "@/lib/format";
import {
  DESCUENTO_POR_DURACION,
  DURACIONES_PLAN,
  MESES_POR_DURACION,
  PLANES_COMERCIALES,
  etiquetaDuracion,
  precioPeriodo,
  type DuracionPlan,
} from "@/lib/planesComerciales";
import {
  guardarPeriodosPlanV2,
  listarPeriodosAdminV2,
  type PeriodosPlanAdmin,
} from "@/lib/periodosNube";
import { cn } from "@/lib/utils";

interface FilaPeriodo {
  descuento: string;
  precio: string;
  manual: boolean;
}

interface EditorPlan {
  base: string;
  filas: Record<string, FilaPeriodo>;
}

function precioCalculado(
  base: number,
  dias: DuracionPlan,
  descuentoPct: number,
): number {
  const descuento = Math.min(95, Math.max(0, descuentoPct)) / 100;
  return Math.round(base * MESES_POR_DURACION[dias] * (1 - descuento));
}

function fallbackAdmin(): PeriodosPlanAdmin[] {
  return PLANES_COMERCIALES.map((plan, indice) => ({
    planId: `fallback-${indice}`,
    nombre: plan.nombre,
    precioBase: plan.precioArs,
    precios: Object.fromEntries(
      DURACIONES_PLAN.map((dias) => [
        String(dias),
        precioPeriodo(plan, dias),
      ]),
    ),
    descuentos: Object.fromEntries(
      DURACIONES_PLAN.map((dias) => [
        String(dias),
        Math.round(
          (plan.descuentos?.[dias] ?? DESCUENTO_POR_DURACION[dias]) * 100,
        ),
      ]),
    ),
  }));
}

function editorDesde(plan: PeriodosPlanAdmin): EditorPlan {
  const base = plan.precioBase ?? plan.precios["30"] ?? 0;
  const filas: Record<string, FilaPeriodo> = {};

  for (const dias of DURACIONES_PLAN) {
    const descuento =
      plan.descuentos?.[String(dias)] ??
      Math.round(DESCUENTO_POR_DURACION[dias] * 100);
    const precio =
      plan.precios[String(dias)] ?? precioCalculado(base, dias, descuento);
    const esperado = precioCalculado(base, dias, descuento);
    filas[String(dias)] = {
      descuento: String(descuento),
      precio: String(precio),
      manual: Math.round(precio) !== esperado,
    };
  }

  return { base: String(base), filas };
}

/**
 * Matriz de descuentos por plazo (30/90/120/180/365).
 *
 * El precio base y el porcentaje de cada plazo recalculan el total y el
 * equivalente mensual. Si se toca un total, esa fila queda en modo manual
 * hasta que se vuelva a calcular o se cambie el porcentaje.
 */
export function PeriodosCard() {
  const { toast } = useToast();
  const [planes, setPlanes] = useState<PeriodosPlanAdmin[]>([]);
  const [editores, setEditores] = useState<Record<string, EditorPlan>>({});
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [guardadoExitoso, setGuardadoExitoso] = useState<string | null>(null);
  const [sinSql, setSinSql] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const resultado = await listarPeriodosAdminV2();
    setCargando(false);

    if (!resultado.ok) {
      const fallback = fallbackAdmin();
      setSinSql(Boolean(resultado.sinSql));
      if (!resultado.sinSql) {
        setError(resultado.error ?? "No pudimos leer los precios.");
      }
      setPlanes(fallback);
      setEditores(
        Object.fromEntries(
          fallback.map((plan) => [plan.planId, editorDesde(plan)]),
        ),
      );
      return;
    }

    setSinSql(false);
    setPlanes(resultado.planes);
    setEditores(
      Object.fromEntries(
        resultado.planes.map((plan) => [plan.planId, editorDesde(plan)]),
      ),
    );
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const actualizarFila = (
    planId: string,
    dias: DuracionPlan,
    cambio: Partial<FilaPeriodo> | ((fila: FilaPeriodo) => FilaPeriodo),
  ) => {
    setEditores((actual) => {
      const editor = actual[planId];
      if (!editor) return actual;
      const clave = String(dias);
      const filaActual = editor.filas[clave];
      if (!filaActual) return actual;
      const fila =
        typeof cambio === "function"
          ? cambio(filaActual)
          : { ...filaActual, ...cambio };
      return {
        ...actual,
        [planId]: { ...editor, filas: { ...editor.filas, [clave]: fila } },
      };
    });
  };

  const cambiarBase = (planId: string, valor: string) => {
    setEditores((actual) => {
      const editor = actual[planId];
      if (!editor) return actual;
      const base = Number(valor);
      const filas = { ...editor.filas };

      for (const dias of DURACIONES_PLAN) {
        const fila = filas[String(dias)];
        if (!fila || fila.manual) continue;
        const descuento = Number(fila.descuento);
        if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(descuento)) {
          continue;
        }
        filas[String(dias)] = {
          ...fila,
          precio: String(precioCalculado(base, dias, descuento)),
        };
      }

      return { ...actual, [planId]: { base: valor, filas } };
    });
  };

  const cambiarDescuento = (planId: string, dias: DuracionPlan, valor: string) => {
    const editor = editores[planId];
    const base = Number(editor?.base);
    const descuento = Number(valor);
    actualizarFila(planId, dias, (fila) => {
      const recalcular =
        Number.isFinite(base) &&
        base > 0 &&
        Number.isFinite(descuento) &&
        descuento >= 0 &&
        descuento <= 100;
      return {
        ...fila,
        descuento: valor,
        manual: false,
        precio: recalcular
          ? String(precioCalculado(base, dias, descuento))
          : fila.precio,
      };
    });
  };

  const cambiarPrecio = (planId: string, dias: DuracionPlan, valor: string) => {
    actualizarFila(planId, dias, { precio: valor, manual: true });
  };

  const recalcularFila = (planId: string, dias: DuracionPlan) => {
    const editor = editores[planId];
    if (!editor) return;
    const base = Number(editor.base);
    const descuento = Number(editor.filas[String(dias)]?.descuento);
    if (
      !Number.isFinite(base) ||
      base <= 0 ||
      !Number.isFinite(descuento) ||
      descuento < 0 ||
      descuento > 100
    ) {
      return;
    }
    actualizarFila(planId, dias, {
      manual: false,
      precio: String(precioCalculado(base, dias, descuento)),
    });
  };

  const guardar = async (plan: PeriodosPlanAdmin) => {
    if (plan.planId.startsWith("fallback-")) return;
    const editor = editores[plan.planId];
    if (!editor) return;

    const base = Number(editor.base);
    if (!Number.isFinite(base) || base <= 0) {
      toast({ title: "Precio base inválido", tone: "error" });
      return;
    }

    const precios: Record<string, number> = {};
    const descuentos: Record<string, number> = {};

    for (const dias of DURACIONES_PLAN) {
      const fila = editor.filas[String(dias)];
      const descuento = Number(fila?.descuento);
      const precio = Number(fila?.precio);
      if (
        !Number.isFinite(descuento) ||
        descuento < 0 ||
        descuento > 100 ||
        !Number.isFinite(precio) ||
        precio <= 0
      ) {
        toast({
          title: "Revisá los valores",
          description: `${plan.nombre} · ${etiquetaDuracion(dias)}`,
          tone: "error",
        });
        return;
      }
      descuentos[String(dias)] = Math.round(descuento * 100) / 100;
      precios[String(dias)] = Math.round(precio);
    }

    setGuardando(plan.planId);
    setError(null);
    setGuardadoExitoso(null);
    const resultado = await guardarPeriodosPlanV2(
      plan.planId,
      Math.round(base),
      descuentos,
      precios,
    );
    setGuardando(null);

    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos guardar la matriz.");
      toast({
        title: "No pudimos guardar",
        description: resultado.error,
        tone: "error",
      });
      return;
    }

    setGuardadoExitoso(plan.planId);
    setPlanes((actual) =>
      actual.map((item) =>
        item.planId === plan.planId
          ? {
              ...item,
              precioBase: Math.round(base),
              precios,
              descuentos,
            }
          : item,
      ),
    );
    toast({
      title: "Matriz actualizada",
      description: "La landing toma los cambios en la próxima visita.",
      tone: "success",
    });
  };

  return (
    <Card>
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-h2 text-ink">
                Descuentos por plazo
              </h2>
              <Badge tone="outline">{planes.length} planes</Badge>
            </div>
            <p className="mt-0.5 max-w-2xl text-sm text-ink-2">
              Cambiá el precio mensual o el % de cada plazo y el total se
              recalcula. Si ajustás un total a mano, queda marcado como manual
              hasta que lo recalcules.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void cargar()}
            loading={cargando}
            iconLeft={<RefreshCw className="h-4 w-4" />}
          >
            Recargar
          </Button>
        </div>

        {sinSql ? (
          <p className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-amber"
            />
            <span>
              Falta aplicar la Fase 81 (
              <code className="rounded bg-paper/60 px-1 text-xs">
                supabase/sql/fase81-descuentos-periodos.sql
              </code>
              ). Se muestra la matriz de respaldo en modo lectura.
            </span>
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="space-y-4">
          {planes.map((plan) => {
            const editor = editores[plan.planId];
            if (!editor) return null;
            const esFallback = plan.planId.startsWith("fallback-");
            const bloqueado = sinSql || esFallback || cargando;

            return (
              <div
                key={plan.planId}
                className="rounded-lg border border-line bg-surface-2/30 p-3"
              >
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-h3 text-ink">
                      {plan.nombre}
                    </p>
                    <p className="text-xs text-ink-3">
                      Precio por negocio · 1 mes base = 30 días
                    </p>
                  </div>
                  <div className="w-full max-w-[190px]">
                    <label
                      htmlFor={`base-${plan.planId}`}
                      className="text-[11px] font-medium text-ink-2"
                    >
                      Precio mensual base (ARS)
                    </label>
                    <Input
                      id={`base-${plan.planId}`}
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      value={editor.base}
                      onChange={(evento) =>
                        cambiarBase(plan.planId, evento.target.value)
                      }
                      disabled={bloqueado || guardando !== null}
                      className="focus-ring h-11 w-full rounded-md border border-line bg-surface px-3 text-body text-ink placeholder:text-ink-3"
                    />
                  </div>

                  <div className="w-full max-w-[190px]">
                    <label
                      htmlFor={`actualizado-${plan.planId}`}
                      className="text-[11px] font-medium text-ink-2"
                    >
                      Última actualización
                    </label>
                    <Input
                      id={`actualizado-${plan.planId}`}
                      type="text"
                      value={plan.actualizado_en ? new Date(plan.actualizado_en).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'}
                      disabled
                      className="mt-1 h-10 font-mono bg-surface-2/50 text-ink-3"
                    />
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  {DURACIONES_PLAN.map((dias) => {
                    const fila = editor.filas[String(dias)];
                    const precio = Number(fila?.precio);
                    const meses = MESES_POR_DURACION[dias];
                    const descuentoPct = Number(fila?.descuento);
                    return (
                      <div
                        key={dias}
                        className="grid gap-2 rounded-md border border-line bg-surface p-2 sm:grid-cols-[1.1fr_0.8fr_1fr_1fr_auto] sm:items-end"
                      >
                        <div className="bg-surface-2/50 rounded-md p-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                            Plazo
                          </p>
                          <p className="text-sm font-semibold text-ink">
                            {etiquetaDuracion(dias)}
                          </p>
                        </div>

                        <label className="block">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                            % Descuento
                          </span>
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            inputMode="decimal"
                            value={fila?.descuento ?? ""}
                            onChange={(evento) =>
                              cambiarDescuento(
                                plan.planId,
                                dias,
                                evento.target.value,
                              )
                            }
                            disabled={bloqueado || guardando !== null}
                            aria-label={`${plan.nombre}: descuento ${etiquetaDuracion(
                              dias,
                            )}`}
                            className="mt-1 h-10 font-mono"
                          />
                        </label>

                        <label className="block">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                            Total ARS — Se ve en landing
                          </span>
                          <Input
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            value={fila?.precio ?? ""}
                            onChange={(evento) =>
                              cambiarPrecio(
                                plan.planId,
                                dias,
                                evento.target.value,
                              )
                            }
                            disabled={bloqueado || guardando !== null}
                            aria-label={`${plan.nombre}: total ${etiquetaDuracion(
                              dias,
                            )}`}
                            className="mt-1 h-10 font-mono"
                          />
                        </label>

                        <label className="block">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                            Equivalente/mes
                          </span>
                          <div className="mt-1 h-10 flex items-center font-mono text-sm tabular text-ink-2 bg-surface-2/50 rounded-md px-3">
                            {Number.isFinite(precio) && precio > 0
                              ? `${formatMoney(
                                  Math.round(precio / meses),
                                )}/mes`
                              : "—"}
                          </div>
                        </label>

                        <div className="flex items-center gap-1.5 sm:justify-end">
                          {fila?.manual ? (
                            <>
                              <Badge tone="amber" className="text-[10px]">
                                Manual
                              </Badge>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  recalcularFila(plan.planId, dias)
                                }
                                disabled={bloqueado || guardando !== null}
                                iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
                                aria-label={`Recalcular ${plan.nombre} ${etiquetaDuracion(
                                  dias,
                                )}`}
                              >
                                Recalcular
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 flex justify-end">
                  <Button
                    size="sm"
                    onClick={() => void guardar(plan)}
                    loading={guardando === plan.planId}
                    disabled={bloqueado || guardando !== null}
                    variant={guardadoExitoso === plan.planId ? "success" : "primary"}
                    className={cn(
                      guardadoExitoso === plan.planId
                        ? "bg-blue-600 text-white hover:bg-blue-700"
                        : "",
                    )}
                    iconLeft={
                      guardadoExitoso === plan.planId ? (
                        <>
                          <Check className="h-4 w-4" />
                          ✓ Guardado
                        </>
                      ) : (
                        <Save className="h-4 w-4" />
                      )
                    }
                  >
                    {guardando === plan.planId
                      ? "Guardando..."
                      : guardadoExitoso === plan.planId
                      ? "✓ Guardado"
                      : `Guardar ${plan.nombre}`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-ink-2">
          La landing usa el total guardado; si una fila queda manual, se
          respeta ese importe. El equivalente mensual es solo informativo.
        </p>
      </div>
    </Card>
  );
}