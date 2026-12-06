/**
 * Base USD de los planes y control de desfase (Fase 89).
 *
 * El precio comercial de referencia es **USD**, pero la base guarda **ARS** en
 * `planes.precio_usd` (contrato de la Fase 65/81, no se toca). Este módulo hace
 * la traducción con la cotización blue vigente y calcula las equivalencias en
 * las demás monedas LATAM.
 *
 * Módulo puro (sin React ni Supabase) para poder testearlo con `node --test`.
 * Ninguna función hace red: reciben `TasasConversion` ya cacheada.
 */

import {
  MONEDAS,
  convertirDesdeUsd,
  normalizarArsPorUsd,
  type Moneda,
  type TasasConversion,
} from "./monedas.ts";
import { ARS_POR_USD_REFERENCIA, TOLERANCIA_PISO_ARS } from "./planesComerciales.ts";

/**
 * ARS que corresponden a un precio en USD, con el blue recibido.
 * Redondea a peso: es el importe que se guarda y el que ve la landing.
 */
export function arsDesdeUsd(
  usd: number,
  tasas?: TasasConversion | null,
): number {
  const valor = Number.isFinite(usd) ? usd : 0;
  return Math.round(valor * normalizarArsPorUsd(tasas?.arsPorUsd));
}

/** USD implícito de un importe en ARS (sin redondear: lo formatea la UI). */
export function usdDesdeArs(
  ars: number,
  tasas?: TasasConversion | null,
): number {
  const valor = Number.isFinite(ars) ? ars : 0;
  return valor / normalizarArsPorUsd(tasas?.arsPorUsd);
}

/** USD comercial del tarifario histórico (referencia fija de $1.000). */
export function usdNominalDesdeArs(ars: number): number {
  const valor = Number.isFinite(ars) ? ars : 0;
  return valor / ARS_POR_USD_REFERENCIA;
}

/**
 * Equivalencias de un precio en USD para las 8 monedas del producto.
 * ARS usa el blue; LATAM usa las tasas automáticas (o las constantes).
 */
export function equivalenciasDeUsd(
  usd: number,
  tasas?: TasasConversion | null,
): Record<Moneda, number> {
  const salida = {} as Record<Moneda, number>;
  for (const moneda of MONEDAS) {
    salida[moneda] = convertirDesdeUsd(usd, moneda, tasas);
  }
  return salida;
}

/** Límites de `planes.precio_usd` (ARS) definidos por la base (Fase 82). */
export const PRECIO_MINIMO_PLAN_ARS = 1_000;
export const PRECIO_MAXIMO_PLAN_ARS = 5_000_000;

/** Mensaje de validación del precio en ARS, o `null` si está dentro del rango. */
export function validarPrecioPlanArs(
  ars: number,
  permitirCero = false,
): string | null {
  if (!Number.isFinite(ars) || ars < 0) {
    return "El precio tiene que ser un número mayor o igual a 0.";
  }
  if (ars === 0) {
    return permitirCero
      ? null
      : "El precio 0 solo está permitido para el plan Freemium.";
  }
  if (ars < PRECIO_MINIMO_PLAN_ARS) {
    return `El precio mínimo es ${PRECIO_MINIMO_PLAN_ARS.toLocaleString("es-AR")} ARS por mes.`;
  }
  if (ars > PRECIO_MAXIMO_PLAN_ARS) {
    return `El precio máximo es ${PRECIO_MAXIMO_PLAN_ARS.toLocaleString("es-AR")} ARS por mes.`;
  }
  return null;
}

/**
 * ¿Se puede convertir USD ⇄ ARS con esta cotización?
 * Con `stale` (fallback de $1.000) el ARS guardado quedaría distorsionado.
 */
export function cotizacionConvertible(
  cotizacion: { stale?: boolean; arsPorUsd?: number } | null | undefined,
): boolean {
  if (!cotizacion || cotizacion.stale) return false;
  const ars = Number(cotizacion.arsPorUsd);
  return Number.isFinite(ars) && ars > 0;
}

/**
 * Precio total de un plazo partiendo de un precio **mensual en USD**.
 *
 * `usdMes × meses × (1 − descuento)` y recién al final se pasa a ARS, para
 * redondear una sola vez (igual que el guardado actual).
 */
export function precioPeriodoDesdeUsd(
  usdMes: number,
  meses: number,
  descuentoPct: number,
  tasas?: TasasConversion | null,
): number {
  const mesesSaneados = Number.isFinite(meses) && meses > 0 ? meses : 1;
  const descuento = Math.min(95, Math.max(0, Number(descuentoPct) || 0)) / 100;
  const usdPeriodo = (Number.isFinite(usdMes) ? usdMes : 0) * mesesSaneados * (1 - descuento);
  return arsDesdeUsd(usdPeriodo, tasas);
}

export interface DesfasePlan {
  /** USD real del ARS guardado, a la cotización vigente. */
  usdReal: number;
  /** ARS que debería tener el plan para el USD del tarifario. */
  arsSugerido: number;
  /** Diferencia porcentual del USD real contra el tarifario (>0 = más caro). */
  deltaPct: number;
  /** `true` si el plan quedó por debajo del USD del tarifario. */
  vencido: boolean;
}

/**
 * Compara el ARS guardado con el USD del tarifario para detectar planes que
 * quedaron desactualizados respecto del blue.
 */
export function desfaseDelPlan(
  arsGuardado: number,
  usdTarifario: number,
  tasas?: TasasConversion | null,
): DesfasePlan {
  const ars = Number.isFinite(arsGuardado) ? arsGuardado : 0;
  const usd = Number.isFinite(usdTarifario) ? usdTarifario : 0;
  const usdReal = usdDesdeArs(ars, tasas);
  const arsSugerido = arsDesdeUsd(usd, tasas);
  const deltaPct = usd > 0 ? ((usdReal - usd) / usd) * 100 : 0;

  return {
    usdReal,
    arsSugerido,
    deltaPct,
    vencido: arsSugerido > 0 && ars < arsSugerido * (1 - TOLERANCIA_PISO_ARS),
  };
}
