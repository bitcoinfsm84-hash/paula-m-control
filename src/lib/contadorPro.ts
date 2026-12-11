/**
 * Contador público de cupos Pro y presentación segura en la landing.
 *
 * Módulo puro (sin React ni Supabase). Las reglas existen para no mostrar
 * "0 contrataciones esta semana" ni escasez inventada:
 *
 * - 0 cupos: mensaje de lanzamiento, sin ritmo ni "quedan".
 * - 1–4 cupos: acumulado, sin ritmo semanal (todavía es ruido).
 * - 5+ cupos: acumulado + ritmo solo si hay 3 o más altas en 7 días.
 * - "Quedan X" solo cuando el tramo tiene 5 o menos lugares y X > 0.
 * - 61+ (sin tope): tarifa estándar, sin escasez.
 */

import { etiquetaTramo } from "./planProDatos.ts";
import { formatearArs } from "./suscripcion.ts";

export interface ContadorPro {
  cuposAsignados: number;
  siguienteCupo: number;
  tramo: number;
  tramoEtiqueta: string;
  topeTramo: number | null;
  precioArs: number;
  /** Fase 114: precio comercial en USD del tramo; null si no está configurado. */
  precioUsd?: number | null;
  /** Fase 114: tasa ARS/USD usada al guardar; null si no está configurada. */
  arsPorUsd?: number | null;
  altas7d: number;
  altasTotal: number;
}

export interface PresentacionContador {
  mostrar: boolean;
  titulo: string;
  detalle: string;
  /** "5 altas esta semana", solo con volumen suficiente. */
  ritmo: string | null;
  /** "Quedan 2 cupos en este tramo", solo si es verdad. */
  escasez: string | null;
  cupoSiguiente: number | null;
  tramoEtiqueta: string | null;
  precioArs: number | null;
  /** Fase 114: referencia USD del mismo tramo, si está configurada. */
  precioUsd?: number | null;
  restantesTramo: number | null;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  if (Array.isArray(valor)) return objeto(valor[0]);
  if (typeof valor === "object" && valor !== null) {
    return valor as Record<string, unknown>;
  }
  return null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function enteroNoNegativo(valor: unknown): number | null {
  const n = numero(valor);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : null;
}

function enteroPositivo(valor: unknown): number | null {
  const n = enteroNoNegativo(valor);
  return n !== null && n >= 1 ? n : null;
}

/**
 * Normaliza la respuesta de `contador_pro_publico()` (snake_case).
 * Devuelve `null` si falta lo esencial; el llamador oculta el contador.
 */
export function normalizarContador(valor: unknown): ContadorPro | null {
  const fila = objeto(valor);
  if (!fila) return null;

  const cuposAsignados = enteroNoNegativo(
    fila.cupos_asignados ?? fila.cuposAsignados,
  );
  const siguienteCupo = enteroPositivo(
    fila.siguiente_cupo ?? fila.siguienteCupo,
  );
  const tramo = enteroPositivo(fila.tramo);
  const precioArs = numero(fila.precio_ars ?? fila.precioArs);

  if (
    cuposAsignados === null ||
    siguienteCupo === null ||
    tramo === null ||
    tramo < 1 ||
    tramo > 4 ||
    precioArs === null ||
    precioArs <= 0
  ) {
    return null;
  }

  const topeCrudo = fila.tope_tramo ?? fila.topeTramo;
  const topeTramo =
    topeCrudo === null || topeCrudo === undefined
      ? null
      : enteroNoNegativo(topeCrudo);

  const precioUsdCrudo = numero(fila.precio_usd ?? fila.precioUsd);
  const precioUsd =
    precioUsdCrudo !== null && precioUsdCrudo > 0 ? precioUsdCrudo : null;
  const arsPorUsdCrudo = numero(fila.ars_por_usd ?? fila.arsPorUsd);
  const arsPorUsd =
    arsPorUsdCrudo !== null && arsPorUsdCrudo > 0 ? arsPorUsdCrudo : null;

  const altas7d =
    enteroNoNegativo(fila.altas_7d ?? fila.altas7d) ?? 0;
  const altasTotal =
    enteroNoNegativo(fila.altas_total ?? fila.altasTotal) ?? cuposAsignados;

  return {
    cuposAsignados,
    siguienteCupo,
    tramo,
    tramoEtiqueta:
      texto(fila.tramo_etiqueta ?? fila.tramoEtiqueta) ??
      etiquetaTramo(tramo),
    topeTramo,
    precioArs,
    precioUsd,
    arsPorUsd,
    altas7d,
    altasTotal,
  };
}

/**
 * Textos para la landing. No muestra ritmo semanal con menos de 5 cupos y
 * nunca muestra "0 altas". La escasez solo aparece si el tramo está por
 * llenarse (5 o menos lugares).
 */
export function presentacionContador(
  contador: ContadorPro | null | undefined,
): PresentacionContador {
  const vacia: PresentacionContador = {
    mostrar: false,
    titulo: "",
    detalle: "",
    ritmo: null,
    escasez: null,
    cupoSiguiente: null,
    tramoEtiqueta: null,
    precioArs: null,
    precioUsd: null,
    restantesTramo: null,
  };

  if (!contador) return vacia;

  const precio = formatearArs(contador.precioArs);
  const restantesTramo =
    contador.topeTramo === null
      ? null
      : Math.max(0, contador.topeTramo - contador.cuposAsignados);

  const base = {
    mostrar: true,
    cupoSiguiente: contador.siguienteCupo,
    tramoEtiqueta: contador.tramoEtiqueta,
    precioArs: contador.precioArs,
    precioUsd: contador.precioUsd ?? null,
    restantesTramo,
  };

  if (contador.cuposAsignados === 0) {
    return {
      ...base,
      titulo: "Cupos de lanzamiento abiertos",
      detalle: `Los primeros 20 comercios entran a ${precio}/mes por 12 meses.`,
      ritmo: null,
      escasez: null,
    };
  }

  if (contador.cuposAsignados < 5) {
    return {
      ...base,
      titulo: `Ya son ${contador.cuposAsignados} comercios Pro`,
      detalle: `Todavía quedan cupos de lanzamiento a ${precio}/mes.`,
      ritmo: null,
      escasez: null,
    };
  }

  // Con volumen alcanza para mostrar ritmo; con 0 no se muestra nada.
  const ritmo =
    contador.altas7d >= 3 ? `${contador.altas7d} altas esta semana` : null;
  const escasez =
    restantesTramo !== null && restantesTramo > 0 && restantesTramo <= 5
      ? `Quedan ${restantesTramo} cupos en este tramo`
      : null;

  if (contador.topeTramo === null) {
    return {
      ...base,
      titulo: "Tarifa estándar",
      detalle: `Cupo ${contador.siguienteCupo} en adelante · ${precio}/mes.`,
      ritmo,
      escasez: null,
    };
  }

  return {
    ...base,
    titulo: `Cupo ${contador.siguienteCupo} · ${contador.tramoEtiqueta}`,
    detalle: `Precio del tramo: ${precio}/mes.`,
    ritmo,
    escasez,
  };
}

/**
 * Precio de un período a partir del precio mensual del tramo.
 * Aplica el descuento del plazo (0 a 0,95) como `calcularPeriodos`.
 */
export function precioTramoPeriodo(
  precioMensual: number,
  dias: number,
  descuentos: Partial<Record<number, number>> | null | undefined,
): number {
  const base = Number(precioMensual);
  const plazo = Number(dias);
  if (!Number.isFinite(base) || base <= 0) return 0;
  if (!Number.isFinite(plazo) || plazo <= 0) return 0;

  const meses = Math.max(1, Math.round(plazo / 30));
  const crudo = Number(descuentos?.[plazo]);
  const descuento = Number.isFinite(crudo)
    ? Math.min(0.95, Math.max(0, crudo))
    : 0;

  return Math.round(base * meses * (1 - descuento));
}
