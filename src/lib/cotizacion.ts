/**
 * Cotización del dólar blue + tasas LATAM (Fase 86/87).
 *
 * Módulo puro (sin red ni Supabase): normaliza la respuesta del proxy
 * `/api/cotizacion`, guarda/lee una caché local con vencimiento y define los
 * fallbacks si no hay cotización.
 *
 * - `ARS` sale del dólar blue (dolarapi), no de la tasa oficial.
 * - El resto de LATAM sale de un proveedor de tipos de cambio (open.er-api,
 *   con jsDelivr de respaldo), expresado como unidades por 1 USD.
 * - No se persiste en Supabase y no se consulta en SSR: la landing y el panel
 *   la piden desde el navegador con caché, para no sumar Egress ni Disk IO.
 */

import { ARS_POR_USD_FALLBACK, type Moneda } from "./monedas.ts";

/** Cada cuánto se revalida la cotización en el navegador. */
export const COTIZACION_TTL_MS = 60 * 60 * 1000;

export const CLAVE_COTIZACION = "pm:cotizacion:blue";

/** Monedas LATAM que se toman del proveedor de tipos de cambio. */
export const MONEDAS_TASAS: readonly Moneda[] = [
  "MXN",
  "CLP",
  "COP",
  "UYU",
  "PEN",
  "BRL",
] as const;

export interface Cotizacion {
  /** ARS por 1 USD (blue). */
  arsPorUsd: number;
  /** Unidades por 1 USD de cada moneda LATAM (sólo las disponibles). */
  tasas: Partial<Record<Moneda, number>>;
  /** De dónde salió el blue: `dolarapi`, `cache`, `fallback`. */
  fuente: string;
  /** De dónde salieron las tasas: `open.er-api`, `jsdelivr`, `fallback`. */
  fuenteTasas: string;
  /** ISO de la última actualización del blue. */
  actualizadoEn: string | null;
  /** ISO de la última actualización de las tasas. */
  actualizadoTasasEn: string | null;
  /** `true` si el blue es el fallback porque la fuente falló. */
  stale: boolean;
  /** `true` si las tasas son fallback o están incompletas. */
  staleTasas: boolean;
}

export interface AlmacenCotizacion {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
}

export function cotizacionFallback(): Cotizacion {
  return {
    arsPorUsd: ARS_POR_USD_FALLBACK,
    tasas: {},
    fuente: "fallback",
    fuenteTasas: "fallback",
    actualizadoEn: null,
    actualizadoTasasEn: null,
    stale: true,
    staleTasas: true,
  };
}

function positivo(valor: unknown): number | null {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

/** Normaliza un mapa de monedas (case-insensitive) a unidades por USD. */
export function normalizarTasas(
  valor: unknown,
): Partial<Record<Moneda, number>> {
  if (typeof valor !== "object" || valor === null) return {};
  const salida: Partial<Record<Moneda, number>> = {};

  for (const [clave, crudo] of Object.entries(valor as Record<string, unknown>)) {
    const codigo = clave.toUpperCase() as Moneda;
    if (!MONEDAS_TASAS.includes(codigo)) continue;
    const numero = positivo(crudo);
    if (numero != null) salida[codigo] = numero;
  }

  return salida;
}

function faltanTasas(tasas: Partial<Record<Moneda, number>>): boolean {
  return MONEDAS_TASAS.some((moneda) => tasas[moneda] == null);
}

/**
 * Normaliza la respuesta del proxy o de la caché.
 * Acepta `{ arsPorUsd | venta }` y `{ tasas }`; si no hay números válidos,
 * devuelve fallback (con las tasas que sí hayan llegado).
 */
export function normalizarCotizacion(valor: unknown): Cotizacion {
  if (typeof valor !== "object" || valor === null) return cotizacionFallback();
  const fila = valor as Record<string, unknown>;

  const ars = positivo(fila.arsPorUsd) ?? positivo(fila.venta);
  const tasas = normalizarTasas(fila.tasas);
  const sinArs = ars == null;

  return {
    arsPorUsd: ars ?? cotizacionFallback().arsPorUsd,
    tasas,
    fuente: sinArs ? "fallback" : texto(fila.fuente) ?? "dolarapi",
    fuenteTasas: texto(fila.fuenteTasas) ?? "fallback",
    actualizadoEn: sinArs ? null : texto(fila.actualizadoEn),
    actualizadoTasasEn: texto(fila.actualizadoTasasEn),
    stale: sinArs || fila.stale === true,
    staleTasas: fila.staleTasas === true || faltanTasas(tasas),
  };
}

/** Lee la caché local; `null` si falta, está rota o venció. */
export function leerCotizacionCache(
  almacen: AlmacenCotizacion | null,
  ahora = Date.now(),
  ttlMs = COTIZACION_TTL_MS,
): Cotizacion | null {
  if (!almacen) return null;
  try {
    const crudo = almacen.getItem(CLAVE_COTIZACION);
    if (!crudo) return null;
    const datos = JSON.parse(crudo) as { guardadoEn?: unknown; valor?: unknown };
    const guardadoEn = Number(datos.guardadoEn);
    if (!Number.isFinite(guardadoEn) || ahora - guardadoEn >= ttlMs) return null;
    const cotizacion = normalizarCotizacion(datos.valor);
    return cotizacion.stale && cotizacion.staleTasas ? null : cotizacion;
  } catch {
    return null;
  }
}

/** Guarda la cotización con la marca de tiempo (silencioso si falla). */
export function guardarCotizacionCache(
  almacen: AlmacenCotizacion | null,
  cotizacion: Cotizacion,
  ahora = Date.now(),
): void {
  if (!almacen) return;
  try {
    almacen.setItem(
      CLAVE_COTIZACION,
      JSON.stringify({ guardadoEn: ahora, valor: cotizacion }),
    );
  } catch {
    /* storage bloqueado o lleno */
  }
}

/** ¿La cotización es vieja (o de fallback)? */
export function cotizacionVencida(
  cotizacion: Cotizacion,
  ahora = Date.now(),
  ttlMs = COTIZACION_TTL_MS,
): boolean {
  if (cotizacion.stale) return true;
  const actualizado = cotizacion.actualizadoEn
    ? Date.parse(cotizacion.actualizadoEn)
    : Number.NaN;
  if (!Number.isFinite(actualizado)) return false;
  return ahora - actualizado >= ttlMs;
}
