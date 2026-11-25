/**
 * Monedas del producto (Fase 85): ARS, USD y LATAM.
 *
 * Módulo puro (sin Supabase, sin React). Reglas:
 * - Un negocio trabaja en **una** moneda: esto es sólo formato, los importes
 *   guardados no se convierten.
 * - Las tasas son **de referencia** y estáticas: no se consulta ninguna API de
 *   cotización (0 Egress). Se usan para mostrar equivalencias en la landing y
 *   en el panel de Superadmin, nunca para cobrar.
 * - `formatMoney()` de `lib/format.ts` queda intacto (los tests fijan ARS);
 *   este módulo agrega `formatearMoneda()` para el resto.
 */

import { ARS_POR_USD_REFERENCIA } from "./planesComerciales.ts";

export const MONEDAS = [
  "ARS",
  "USD",
  "MXN",
  "CLP",
  "COP",
  "UYU",
  "PEN",
  "BRL",
] as const;

export type Moneda = (typeof MONEDAS)[number];

/** Moneda por defecto (negocios existentes y respaldo de la app). */
export const MONEDA_BASE: Moneda = "ARS";

export interface ConfigMoneda {
  /** Nombre legible: "Peso argentino". */
  etiqueta: string;
  /** Símbolo corto: "$", "US$", "R$", "S/". */
  simbolo: string;
  /** Locale para `Intl.NumberFormat`. */
  locale: string;
  /** Decimales al mostrar precios. */
  decimales: 0 | 2;
  /**
   * Referencia estática: cuántos ARS vale 1 unidad de esta moneda.
   * Sólo para equivalencias visuales (landing/Superadmin).
   */
  arsPorUnidad: number;
}

export const MONEDAS_CONFIG: Record<Moneda, ConfigMoneda> = {
  ARS: {
    etiqueta: "Peso argentino",
    simbolo: "$",
    locale: "es-AR",
    decimales: 0,
    arsPorUnidad: 1,
  },
  USD: {
    etiqueta: "Dólar estadounidense",
    simbolo: "US$",
    locale: "es-AR",
    decimales: 2,
    arsPorUnidad: ARS_POR_USD_REFERENCIA,
  },
  MXN: {
    etiqueta: "Peso mexicano",
    simbolo: "$",
    locale: "es-MX",
    decimales: 2,
    arsPorUnidad: 55,
  },
  CLP: {
    etiqueta: "Peso chileno",
    simbolo: "$",
    locale: "es-CL",
    decimales: 0,
    arsPorUnidad: 1.05,
  },
  COP: {
    etiqueta: "Peso colombiano",
    simbolo: "$",
    locale: "es-CO",
    decimales: 0,
    arsPorUnidad: 0.25,
  },
  UYU: {
    etiqueta: "Peso uruguayo",
    simbolo: "$",
    locale: "es-UY",
    decimales: 2,
    arsPorUnidad: 25,
  },
  PEN: {
    etiqueta: "Sol peruano",
    simbolo: "S/",
    locale: "es-PE",
    decimales: 2,
    arsPorUnidad: 270,
  },
  BRL: {
    etiqueta: "Real brasileño",
    simbolo: "R$",
    locale: "pt-BR",
    decimales: 2,
    arsPorUnidad: 185,
  },
};

export function esMoneda(valor: unknown): valor is Moneda {
  return typeof valor === "string" && (MONEDAS as readonly string[]).includes(valor);
}

/** Moneda válida o `ARS` (nunca rompe con datos viejos o basura). */
export function normalizarMoneda(valor: unknown): Moneda {
  return esMoneda(valor) ? valor : MONEDA_BASE;
}

export function configMoneda(moneda: Moneda | null | undefined): ConfigMoneda {
  return MONEDAS_CONFIG[normalizarMoneda(moneda)];
}

export function etiquetaMoneda(moneda: Moneda | null | undefined): string {
  return configMoneda(moneda).etiqueta;
}

/** "USD · Dólar estadounidense" para menús y notas. */
export function etiquetaMonedaConCodigo(moneda: Moneda): string {
  return `${moneda} · ${etiquetaMoneda(moneda)}`;
}

export function simboloMoneda(moneda: Moneda | null | undefined): string {
  return configMoneda(moneda).simbolo;
}

/** Convierte un importe en ARS a la moneda pedida (referencia). */
export function convertirDesdeArs(
  montoArs: number,
  moneda: Moneda | null | undefined,
): number {
  const valor = Number.isFinite(montoArs) ? montoArs : 0;
  const tasa = configMoneda(moneda).arsPorUnidad;
  if (!Number.isFinite(tasa) || tasa <= 0) return valor;
  return valor / tasa;
}

/** Convierte un importe en la moneda pedida a ARS (referencia). */
export function convertirAArs(
  monto: number,
  moneda: Moneda | null | undefined,
): number {
  const valor = Number.isFinite(monto) ? monto : 0;
  const tasa = configMoneda(moneda).arsPorUnidad;
  if (!Number.isFinite(tasa) || tasa <= 0) return valor;
  return valor * tasa;
}

/**
 * Formatea un importe **en la moneda indicada** (sin convertir).
 * `formatearMoneda(15000, "ARS")` → `"$ 15.000"`;
 * `formatearMoneda(15000, "USD")` → `"US$ 15.000,00"`.
 */
export function formatearMoneda(
  monto: number,
  moneda: Moneda | null | undefined,
): string {
  const config = configMoneda(moneda);
  const valor = Number.isFinite(monto) ? monto : 0;

  try {
    return new Intl.NumberFormat(config.locale, {
      style: "currency",
      currency: normalizarMoneda(moneda),
      minimumFractionDigits: config.decimales,
      maximumFractionDigits: config.decimales,
    }).format(valor);
  } catch {
    const redondeado = config.decimales === 0 ? Math.round(valor) : valor;
    return `${config.simbolo} ${redondeado.toLocaleString("es-AR", {
      minimumFractionDigits: config.decimales,
      maximumFractionDigits: config.decimales,
    })}`;
  }
}
