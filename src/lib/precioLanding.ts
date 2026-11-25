/**
 * Cálculo de lo que muestra la landing para un plan y una moneda.
 *
 * Reglas (Fase 91):
 * - El **ARS guardado** es la fuente de verdad del cobro.
 * - El **USD comercial** sale de `plan.precioBaseUsd` si está guardado.
 * - Si no hay USD base, el USD se deriva del ARS **solo con cotización viva**.
 *   Con cotización caída (stale) el USD es *desconocido*: nunca se inventa con
 *   la referencia de $1.000 (ese era el bug de 26/51/103).
 * - El importe principal respeta la moneda elegida (ARS / USD / LATAM).
 *
 * Módulo puro (sin React ni Supabase) para testear con `node --test`.
 */

import {
  convertirDesdeUsd,
  formatearMoneda,
  normalizarMoneda,
  type Moneda,
} from "./monedas.ts";
import {
  descuentoPeriodo,
  mesesDeDuracion,
  precioPeriodo,
  type PlanComercial,
} from "./planesComerciales.ts";
import { usdDesdeArs } from "./preciosPlan.ts";

export interface CotizacionLanding {
  /** ARS por 1 USD (blue). */
  arsPorUsd: number;
  /** `true` si el blue es el fallback porque la fuente falló. */
  stale?: boolean;
  /** Unidades por USD de las monedas LATAM. */
  tasas?: Partial<Record<Moneda, number>>;
}

export interface PrecioLanding {
  /** Moneda del importe principal. */
  moneda: Moneda;
  arsPeriodo: number;
  arsPorMes: number;
  /** USD del período; `null` = desconocido (sin base USD ni cotización viva). */
  usdPeriodo: number | null;
  usdPorMes: number | null;
  descuento: number;
  /** Importe principal formateado en la moneda elegida. */
  principal: string;
  /** Equivalente mensual del principal, formateado. */
  principalPorMes: string;
  /** Línea secundaria (`≈ …`), o `null` si no hay un equivalente confiable. */
  secundario: string | null;
  /** `true` cuando el USD no se puede afirmar (no mostrar números inventados). */
  usdIncierto: boolean;
  /** `true` si el USD salió de `plan.precioBaseUsd`. */
  usaBaseUsd: boolean;
}

function redondearCentavos(valor: number): number {
  return Math.round(valor * 100) / 100;
}

function convertirDesdeUsdConTasas(
  valorUsd: number,
  moneda: Moneda,
  cotizacion: CotizacionLanding,
): number {
  return convertirDesdeUsd(valorUsd, moneda, {
    arsPorUsd: cotizacion.arsPorUsd,
    unidadesPorUsd: cotizacion.tasas,
  });
}

export function precioLanding(opciones: {
  plan: PlanComercial;
  duracion: number;
  moneda: Moneda | string | null | undefined;
  cotizacion: CotizacionLanding;
}): PrecioLanding {
  const { plan, duracion, cotizacion } = opciones;
  const moneda = normalizarMoneda(opciones.moneda);
  const meses = mesesDeDuracion(duracion);
  const descuento = descuentoPeriodo(plan, duracion);

  const arsPeriodo = Math.round(precioPeriodo(plan, duracion));
  const arsPorMes = Math.round(arsPeriodo / meses);

  const baseUsdCrudo = Number(plan.precioBaseUsd);
  const baseUsd =
    Number.isFinite(baseUsdCrudo) && baseUsdCrudo > 0 ? baseUsdCrudo : null;
  const arsPorUsd = Number(cotizacion.arsPorUsd);
  const cotizacionViva =
    cotizacion.stale !== true && Number.isFinite(arsPorUsd) && arsPorUsd > 0;

  let usdPeriodo: number | null = null;
  if (baseUsd !== null) {
    usdPeriodo = redondearCentavos(baseUsd * meses * (1 - descuento));
  } else if (cotizacionViva) {
    usdPeriodo = redondearCentavos(usdDesdeArs(arsPeriodo, { arsPorUsd }));
  }
  const usdPorMes =
    usdPeriodo === null ? null : redondearCentavos(usdPeriodo / meses);

  const formatearSegunMoneda = (valorPeriodo: number, valorMes: number) => {
    if (moneda === "ARS") {
      return {
        principal: formatearMoneda(valorPeriodo, "ARS"),
        porMes: formatearMoneda(valorMes, "ARS"),
      };
    }
    if (moneda === "USD") {
      const usd = usdPeriodo === null ? null : redondearCentavos(valorPeriodo);
      return {
        principal:
          usd === null ? "USD a confirmar" : formatearMoneda(usd, "USD"),
        porMes:
          usdPorMes === null
            ? "USD a confirmar"
            : formatearMoneda(redondearCentavos(valorMes), "USD"),
      };
    }
    if (usdPeriodo === null) {
      return {
        principal: `${moneda} a confirmar`,
        porMes: `${moneda} a confirmar`,
      };
    }
    return {
      principal: formatearMoneda(
        convertirDesdeUsdConTasas(valorPeriodo, moneda, cotizacion),
        moneda,
      ),
      porMes: formatearMoneda(
        convertirDesdeUsdConTasas(valorMes, moneda, cotizacion),
        moneda,
      ),
    };
  };

  // Para USD/LATAM, `valorPeriodo` es el USD (no el ARS). Para ARS es el ARS.
  const valorPeriodo =
    moneda === "ARS" ? arsPeriodo : usdPeriodo ?? 0;
  const valorMes = moneda === "ARS" ? arsPorMes : usdPorMes ?? 0;
  const formato = formatearSegunMoneda(valorPeriodo, valorMes);

  let secundario: string | null = null;
  if (moneda === "ARS") {
    secundario =
      usdPeriodo === null ? null : `≈ ${formatearMoneda(usdPeriodo, "USD")}`;
  } else {
    secundario = `≈ ${formatearMoneda(arsPeriodo, "ARS")}`;
  }

  return {
    moneda,
    arsPeriodo,
    arsPorMes,
    usdPeriodo,
    usdPorMes,
    descuento,
    principal: formato.principal,
    principalPorMes: formato.porMes,
    secundario,
    usdIncierto: usdPeriodo === null,
    usaBaseUsd: baseUsd !== null,
  };
}
