"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatMoney } from "@/lib/format";
import {
  DURACIONES_PLAN,
  PLANES_COMERCIALES,
  etiquetaDuracion,
  precioPeriodo,
  type DuracionPlan,
} from "@/lib/planesComerciales";
import {
  guardarPeriodosPlan,
  listarPeriodosAdmin,
  type PeriodosPlanAdmin,
} from "@/lib/periodosNube";
import { cn } from "@/lib/utils";

type PreciosTexto = Record<string, string>;

function preciosDesde(plan: PeriodosPlanAdmin): PreciosTexto {
  const salida: PreciosTexto = {};
  for (const dias of DURACIONES_PLAN) {
    const precio = plan.precios[String(dias)];
    salida[String(dias)] = precio ? String(Math.round(precio)) : "";
  }
  return salida;
}

function fallbackAdmin(): PeriodosPlanAdmin[] {
  return PLANES_COMERCIALES.map((plan, indice) => ({
    planId: `fallback-${indice}`,
    nombre: plan.nombre,
    precios: Object.fromEntries(
      plan.periodos.map((periodo) => [String(periodo.dias), periodo.precioArs]),
    ),
  }));
}

/**
 * Editor de precios por plazo (30/90/180/365) para los planes del SaaS.
 *
 * Si la Fase 78 no está aplicada, muestra los precios de respaldo en modo
 * lectura y avisa; no intenta guardar contra columnas inexistentes.
 */
export function PeriodosCard() {
  const { toast } = useToast();
  const [planes, setPlanes] = useState<PeriodosPlanAdmin[]>([]);
  const [textos, setTextos] = useState<Record<string, PreciosTexto>>({});
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [sinSql, setSinSql] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const resultado = await listarPeriodosAdmin();
    setCargando(false);

    if (!resultado.ok) {
      setSinSql(Boolean(resultado.sinSql));
      if (!resultado.sinSql) {
        setError(resultado.error ?? "No pudimos leer los precios.");
      }
      setPlanes(fallbackAdmin());
      setTextos(
        Object.fromEntries(
          fallbackAdmin().map((plan) => [plan.planId, preciosDesde(plan)]),
        ),
      );
      return;
    }

    setSinSql(false);
    setPlanes(resultado.planes);
    setTextos(
      Object.fromEntries(
        resultado.planes.map((plan) => [plan.planId, preciosDesde(plan)]),
      ),
    );
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const capacidad = useMemo(() => planes.length, [planes]);

  const cambiar = (planId: string, dias: DuracionPlan, valor: string) => {
    setTextos((actual) => ({
      ...actual,
      [planId]: { ...actual[planId], [String(dias)]: valor },
    }));
  };

  const guardar = async (plan: PeriodosPlanAdmin) => {
    if (plan.planId.startsWith("fallback-")) return;
    const valores = textos[plan.planId] ?? {};
    const precios: Record<string, number> = {};

    for (const dias of DURACIONES_PLAN) {
      const numero = Number(valores[String(dias)]);
      if (!Number.isFinite(numero) || numero <= 0) {
        toast({
          title: "Precio inválido",
          description: `${plan.nombre} · ${etiquetaDuracion(dias)}`,
          tone: "error",
        });
        return;
      }
      precios[String(dias)] = Math.round(numero);
    }

    setGuardando(plan.planId);
    const resultado = await guardarPeriodosPlan(plan.planId, precios);
    setGuardando(null);

    if (!resultado.ok) {
      setSinSql(Boolean(resultado.sinSql));
      if (!resultado.sinSql) {
        toast({
          title: "No pudimos guardar",
          description: resultado.error,
          tone: "error",
        });
      }
      return;
    }

    setPlanes((actual) =>
      actual.map((item) =>
        item.planId === plan.planId ? { ...item, precios } : item,
      ),
    );
    toast({
      title: "Precios actualizados",
      description: "La landing los toma en la próxima visita.",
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
                Precios por plazo
              </h2>
              <Badge tone="outline">{capacidad} planes</Badge>
            </div>
            <p className="mt-0.5 text-sm text-ink-2">
              Precio por negocio para 30, 90, 180 y 365 días. La landing y el
              contrato usan estos valores.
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
              Falta aplicar la Fase 78 (
              <code className="rounded bg-paper/60 px-1 text-xs">
                supabase/sql/fase78-planes-periodos.sql
              </code>
              ). Se muestran los precios de respaldo, sin guardar.
            </span>
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="space-y-3">
          {planes.map((plan) => {
            const valores = textos[plan.planId] ?? {};
            const esFallback = plan.planId.startsWith("fallback-");
            const base = PLANES_COMERCIALES.find(
              (item) => item.nombre === plan.nombre,
            );
            return (
              <div
                key={plan.planId}
                className="rounded-md border border-line bg-surface-2/30 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display text-h3 text-ink">{plan.nombre}</p>
                  {base ? (
                    <p className="text-xs text-ink-3">
                      Referencia landing:{" "}
                      {DURACIONES_PLAN.map((dias) =>
                        formatMoney(precioPeriodo(base, dias)),
                      ).join(" · ")}
                    </p>
                  ) : null}
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-4">
                  {DURACIONES_PLAN.map((dias) => (
                    <label key={dias} className="block">
                      <span className="text-[11px] font-medium text-ink-2">
                        {etiquetaDuracion(dias)}
                      </span>
                      <Input
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        value={valores[String(dias)] ?? ""}
                        onChange={(evento) =>
                          cambiar(plan.planId, dias, evento.target.value)
                        }
                        disabled={
                          sinSql ||
                          esFallback ||
                          cargando ||
                          guardando !== null
                        }
                        aria-label={`${plan.nombre}: precio ${etiquetaDuracion(
                          dias,
                        )}`}
                        className={cn("mt-1 h-10 font-mono")}
                      />
                    </label>
                  ))}
                </div>

                <div className="mt-2 flex justify-end">
                  <Button
                    size="sm"
                    onClick={() => void guardar(plan)}
                    loading={guardando === plan.planId}
                    disabled={
                      sinSql ||
                      esFallback ||
                      cargando ||
                      guardando !== null
                    }
                    iconLeft={<Save className="h-4 w-4" />}
                  >
                    Guardar {plan.nombre}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
