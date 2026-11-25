"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  DURACIONES_PLAN,
  descuentoPeriodo,
  etiquetaDuracion,
  mesesDeDuracion,
  precioPeriodo,
  type DuracionPlan,
  type PlanComercial,
} from "@/lib/planesComerciales";
import { usdDesdeArs } from "@/lib/preciosPlan";
import {
  MONEDAS,
  convertirDesdeUsd,
  etiquetaMoneda,
  formatearMoneda,
  type Moneda,
} from "@/lib/monedas";
import { useCotizacionBlue } from "@/components/cotizacion/use-cotizacion-blue";
import { EstadoTasas } from "@/components/cotizacion/estado-tasas";
import { cn } from "@/lib/utils";

/**
 * Tarjetas de plan con selector de plazo.
 *
 * El precio sale del plan vigente (base + períodos); el CTA lleva a
 * `/suscripcion?plan=<id>&dias=<n>` para contratar/pagar o canjear un código.
 * La prueba de 15 días sigue disponible como acción secundaria.
 */
export function PlanesLanding({
  planes,
  capacidades,
}: {
  planes: readonly PlanComercial[];
  capacidades: readonly string[];
}) {
  const plazos =
    planes[0]?.periodos.map((periodo) => periodo.dias) ?? [...DURACIONES_PLAN];
  const [duracion, setDuracion] = useState<DuracionPlan>(plazos[0] ?? 30);
  const [moneda, setMoneda] = useState<Moneda>("ARS");
  const { cotizacion } = useCotizacionBlue();
  const tasas = {
    arsPorUsd: cotizacion.arsPorUsd,
    unidadesPorUsd: cotizacion.tasas,
  };

  return (
    <div>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-2">
          Plazo
        </p>
        <div
          role="group"
          aria-label="Elegir plazo del plan"
          className="flex flex-wrap gap-1.5"
        >
          {plazos.map((dias) => {
            const activo = duracion === dias;
            return (
              <button
                key={dias}
                type="button"
                aria-pressed={activo}
                onClick={() => setDuracion(dias)}
                className={cn(
                  "focus-ring min-h-[40px] rounded-full border px-3 text-xs font-medium transition",
                  activo
                    ? "border-ink bg-ink text-paper"
                    : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
                )}
              >
                {etiquetaDuracion(dias)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label
          htmlFor="landing-moneda"
          className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-2"
        >
          Moneda
        </label>
        <select
          id="landing-moneda"
          value={moneda}
          onChange={(evento) => setMoneda(evento.target.value as Moneda)}
          className="focus-ring min-h-[36px] rounded-full border border-line bg-surface px-3 text-xs font-medium text-ink-2"
        >
          {MONEDAS.map((codigo) => (
            <option key={codigo} value={codigo}>
              {codigo} · {etiquetaMoneda(codigo)}
            </option>
          ))}
        </select>
        {moneda === "ARS" ? (
          <span className="text-xs text-ink-3">
            Equivalencia en ARS con dólar blue{" "}
            {formatearMoneda(cotizacion.arsPorUsd, "ARS")} · referencia, el cobro
            se confirma al contratar.
          </span>
        ) : (
          <span className="text-xs text-ink-3">
            Equivalencia de referencia; el precio base es en USD.
          </span>
        )}
        <EstadoTasas cotizacion={cotizacion} />
      </div>

      <div
        className={cn(
          "mt-6 grid gap-4 lg:gap-6 lg:pt-8",
          planes.length >= 3
            ? "md:grid-cols-3"
            : planes.length === 2
              ? "md:grid-cols-2"
              : "md:grid-cols-1",
        )}
      >
        {planes.map((plan) => {
          const meses = mesesDeDuracion(duracion);
          const descuento = descuentoPeriodo(plan, duracion);
          // Fase 89: la verdad es el ARS guardado (base USD × blue al editar).
          // El USD se deriva con el blue vigente, así el panel y la landing
          // muestran el mismo número. Sin cotización se usa la referencia.
          const arsPeriodo = precioPeriodo(plan, duracion);
          const arsPorMes = arsPeriodo / meses;
          const usdPeriodo = cotizacion.stale
            ? Math.max(1, plan.precioUsdRef) * meses * (1 - descuento)
            : usdDesdeArs(arsPeriodo, tasas);
          const usdPorMes = usdPeriodo / meses;
          // Fase 86 (patrón de referencia): el precio principal SIEMPRE en USD
          // y debajo la equivalencia en la moneda elegida.
          const precioUsdMostrado = formatearMoneda(usdPeriodo, "USD");
          // En ARS se muestra el importe exacto de la base (sin ida y vuelta).
          const equivalente =
            moneda === "ARS"
              ? formatearMoneda(arsPeriodo, "ARS")
              : formatearMoneda(
                  convertirDesdeUsd(usdPeriodo, moneda, tasas),
                  moneda,
                );
          const equivalentePorMes =
            moneda === "ARS"
              ? formatearMoneda(arsPorMes, "ARS")
              : formatearMoneda(
                  convertirDesdeUsd(usdPorMes, moneda, tasas),
                  moneda,
                );

          return (
            <article
              key={plan.id}
              className={cn(
                "relative flex flex-col rounded-lg border bg-surface p-5 md:p-4 lg:p-6",
                plan.destacado
                  ? "plan-card-forward border-accent/60 lg:z-10 lg:-my-6"
                  : "plan-card border-line hover:border-line-strong focus-within:border-line-strong dark:border-line-strong",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-title text-ink md:text-h2 lg:text-title">
                    {plan.nombre}
                  </h3>
                  <p className="mt-1 text-xs font-medium text-ink-2">
                    {plan.para}
                  </p>
                </div>
                {plan.destacado ? (
                  <Badge stamp tone="accent" tilt className="shrink-0">
                    Recomendado
                  </Badge>
                ) : null}
              </div>

              <p className="mt-4 flex flex-wrap items-baseline gap-1.5">
                <span className="amount text-[2rem] text-ink md:text-[1.6rem] lg:text-[2rem]">
                  {precioUsdMostrado}
                </span>
                <span className="text-xs text-ink-2">
                  /{duracion} días
                </span>
              </p>
              <p className="mt-0.5 text-xs font-medium text-ink-2">
                {moneda === "USD"
                  ? "Pago internacional o manual en USD"
                  : `≈ ${equivalente} (${moneda})`}
              </p>
              <p className="text-xs text-ink-3">
                {descuento > 0
                  ? `Equivale a ${equivalentePorMes}/mes · ${Math.round(
                      descuento * 100,
                    )}% off`
                  : "Precio mensual por negocio"}
              </p>

              <dl className="mt-4 grid gap-1.5 border-t border-line pt-4 text-sm md:text-xs lg:text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-ink-2">Empleadas</dt>
                  <dd className="tabular font-semibold text-ink">
                    {plan.limiteEmpleados}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-ink-2">Revendedoras</dt>
                  <dd className="tabular font-semibold text-ink">
                    {plan.limiteRevendedores}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-ink-2">Plazo</dt>
                  <dd className="font-semibold text-ink">
                    {etiquetaDuracion(duracion)}
                  </dd>
                </div>
              </dl>

              <ul className="mt-4 flex-1 space-y-1.5 border-t border-line pt-4 text-sm md:text-xs lg:text-sm">
                {capacidades.map((capacidad) => (
                  <li key={capacidad} className="flex items-start gap-2">
                    <Check
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                      strokeWidth={2}
                    />
                    <span className="text-ink-2">{capacidad}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 space-y-2">
                <Link
                  href={`/suscripcion?plan=${encodeURIComponent(
                    plan.id,
                  )}&dias=${duracion}`}
                  className={cn(
                    buttonVariants({
                      variant: plan.destacado ? "primary" : "outline",
                      size: "md",
                    }),
                    "w-full gap-2",
                  )}
                >
                  Contratar y pagar
                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4"
                    strokeWidth={1.9}
                  />
                </Link>
                <Link
                  href="/registro"
                  className="focus-ring inline-flex min-h-[40px] w-full items-center justify-center rounded-md text-xs font-semibold text-ink-2 underline-offset-4 hover:text-ink hover:underline"
                >
                  Probar 15 días gratis
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
