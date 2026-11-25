/**
 * Monedas del producto (Fase 86): base USD + ARS por dólar blue.
 *
 * Reglas:
 * - El precio comercial de referencia de los planes está en **USD**.
 * - `ARS` no tiene tasa fija: se resuelve con la cotización blue que llega por
 *   parámetro (`arsPorUsd`). Si falta, se usa el fallback de la referencia.
 * - Las demás monedas LATAM se expresan en **unidades por USD**.
 * - Todo es formato/referencia: los importes guardados no se convierten.
 * - `formatMoney()` de `lib/format.ts` queda intacto.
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

export const MONEDA_BASE: Moneda = "ARS";

/** Moneda de vista por defecto del Superadmin (base de referencia USD). */
export const MONEDA_VISTA_DEFAULT: Moneda = "USD";

/** Fallback si la cotización blue no está disponible (misma referencia histórica). */
export const ARS_POR_USD_FALLBACK = ARS_POR_USD_REFERENCIA;

/** Dólar blue por defecto (sin cotización en vivo). */
export const ARS_POR_USD_REFERENCIA_POR_DEFECTO = ARS_POR_USD_FALLBACK;

export interface ConfigMoneda {
  etiqueta: string;
  simbolo: string;
  locale: string;
  decimales: 0 | 2;
  /**
   * Unidades de esta moneda por 1 USD (MXN 18,5 → 1 USD = 18,5 MXN).
   * Para ARS no aplica: se usa `arsPorUsd` (blue).
   */
  unidadesPorUsd: number;
}

export const MONEDAS_CONFIG: Record<Moneda, ConfigMoneda> = {
  USD: {
    etiqueta: "Dólar estadounidense",
    simbolo: "US$",
    locale: "es-AR",
    decimales: 2,
    unidadesPorUsd: 1,
  },
  ARS: {
    etiqueta: "Peso argentino",
    simbolo: "$",
    locale: "es-AR",
    decimales: 0,
    // No se usa: ARS se calcula con el dólar blue (`arsPorUsd`).
    unidadesPorUsd: 0,
  },
  MXN: {
    etiqueta: "Peso mexicano",
    simbolo: "$",
    locale: "es-MX",
    decimales: 2,
    unidadesPorUsd: 18.5,
  },
  CLP: {
    etiqueta: "Peso chileno",
    simbolo: "$",
    locale: "es-CL",
    decimales: 0,
    unidadesPorUsd: 950,
  },
  COP: {
    etiqueta: "Peso colombiano",
    simbolo: "$",
    locale: "es-CO",
    decimales: 0,
    unidadesPorUsd: 4000,
  },
  UYU: {
    etiqueta: "Peso uruguayo",
    simbolo: "$",
    locale: "es-UY",
    decimales: 2,
    unidadesPorUsd: 40,
  },
  PEN: {
    etiqueta: "Sol peruano",
    simbolo: "S/",
    locale: "es-PE",
    decimales: 2,
    unidadesPorUsd: 3.7,
  },
  BRL: {
    etiqueta: "Real brasileño",
    simbolo: "R$",
    locale: "pt-BR",
    decimales: 2,
    unidadesPorUsd: 5.4,
  },
};

/** Tasas de conversión disponibles en un momento dado. */
export interface TasasConversion {
  /** ARS por 1 USD (blue). Si falta o es inválida, se usa el fallback. */
  arsPorUsd?: number | null;
  /**
   * Override de unidades por USD para LATAM (Fase 87).
   * Si una moneda falta o trae un valor inválido, se usa la constante.
   */
  unidadesPorUsd?: Partial<Record<Moneda, number>> | null;
}

export function esMoneda(valor: unknown): valor is Moneda {
  return typeof valor === "string" && (MONEDAS as readonly string[]).includes(valor);
}

/** Moneda válida o ARS (nunca rompe con datos viejos o basura). */
export function normalizarMoneda(valor: unknown): Moneda {
  return esMoneda(valor) ? valor : MONEDA_BASE;
}

/** Moneda de vista válida o USD (panel de Superadmin). */
export function normalizarMonedaVista(valor: unknown): Moneda {
  return esMoneda(valor) ? valor : MONEDA_VISTA_DEFAULT;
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

/** ARS por USD saneado: finito y > 0, o el fallback. */
export function normalizarArsPorUsd(valor: number | null | undefined): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : ARS_POR_USD_FALLBACK;
}

export function unidadesPorUsd(
  moneda: Moneda | null | undefined,
  tasas?: TasasConversion | null,
): number {
  const codigo = normalizarMoneda(moneda);
  const override = tasas?.unidadesPorUsd?.[codigo];
  if (typeof override === "number" && Number.isFinite(override) && override > 0) {
    return override;
  }
  const config = configMoneda(codigo);
  return config.unidadesPorUsd > 0 ? config.unidadesPorUsd : 1;
}

/**
 * Convierte un importe en USD a la moneda pedida.
 * - ARS: `montoUsd × arsPorUsd` (blue).
 * - LATAM: `montoUsd × unidadesPorUsd`.
 * - USD: identidad.
 */
export function convertirDesdeUsd(
  montoUsd: number,
  moneda: Moneda | null | undefined,
  tasas?: TasasConversion | null,
): number {
  const valor = Number.isFinite(montoUsd) ? montoUsd : 0;
  const destino = normalizarMoneda(moneda);
  if (destino === "USD") return valor;
  if (destino === "ARS") return valor * normalizarArsPorUsd(tasas?.arsPorUsd);
  return valor * unidadesPorUsd(destino, tasas);
}

/** Convierte un importe en ARS a la moneda pedida, pasando por USD con blue. */
export function convertirDesdeArs(
  montoArs: number,
  moneda: Moneda | null | undefined,
  tasas?: TasasConversion | null,
): number {
  const valor = Number.isFinite(montoArs) ? montoArs : 0;
  const destino = normalizarMoneda(moneda);
  if (destino === "ARS") return valor;
  const usd = valor / normalizarArsPorUsd(tasas?.arsPorUsd);
  return convertirDesdeUsd(usd, destino, tasas);
}

/** Convierte un importe en la moneda pedida a ARS (referencia blue). */
export function convertirAArs(
  monto: number,
  moneda: Moneda | null | undefined,
  tasas?: TasasConversion | null,
): number {
  const valor = Number.isFinite(monto) ? monto : 0;
  const origen = normalizarMoneda(moneda);
  if (origen === "ARS") return valor;
  const usd = origen === "USD" ? valor : valor / unidadesPorUsd(origen, tasas);
  return usd * normalizarArsPorUsd(tasas?.arsPorUsd);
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
