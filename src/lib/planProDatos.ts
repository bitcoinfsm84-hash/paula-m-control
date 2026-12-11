/**
 * Datos del Plan Pro de un comercio: cupo, tramo, precio pactado y garantía.
 *
 * Módulo puro (sin React, Supabase ni Next): lo usan la pantalla de
 * suscripción, el panel de SuperAdmin y los tests con `node --test`.
 *
 * La fuente es la fila de `suscripciones` que el miembro puede leer por RLS,
 * con `negocios(slug)` embebido. Si la Fase 1 no está aplicada (columnas
 * faltantes), el llamador debe degradar mostrando solo lo que ya conoce.
 */

/** Precio mensual de lista del Plan Pro (tarifa estándar, cupo 61+). */
export const PRECIO_ESTANDAR_PRO = 35_000;

export type TramoPro = 1 | 2 | 3 | 4;

/** Etiquetas comerciales de los cuatro tramos. */
export const TRAMO_ETIQUETAS: Record<TramoPro, string> = {
  1: "Lanzamiento 1–20",
  2: "Crecimiento 21–40",
  3: "Expansión 41–60",
  4: "Estándar 61+",
};

/** Etiqueta de tramo tolerante a datos viejos o inválidos. */
export function etiquetaTramo(tramo: unknown): string {
  const valor = Number(tramo);
  if (Number.isInteger(valor) && valor >= 1 && valor <= 4) {
    return TRAMO_ETIQUETAS[valor as TramoPro];
  }
  return "Tramo Pro";
}

export type GarantiaEstado =
  | "vigente"
  | "solicitada"
  | "aprobada"
  | "rechazada"
  | "vencida";

export type EstadoCobroPro =
  | "al_dia"
  | "en_gracia"
  | "pendiente"
  | "garantia"
  | "cancelado"
  | "sin_suscripcion";

/** Etiqueta legible del estado de cobro (panel y tablas). */
export const ETIQUETAS_ESTADO_COBRO: Record<EstadoCobroPro, string> = {
  al_dia: "Al día",
  en_gracia: "En gracia",
  pendiente: "Pendiente",
  garantia: "Garantía",
  cancelado: "Cancelado",
  sin_suscripcion: "Sin suscripción",
};

export function etiquetaEstadoCobro(estado: unknown): string {
  return ETIQUETAS_ESTADO_COBRO[normalizarEstadoCobro(estado)];
}

export interface PlanProDatos {
  negocioId: string;
  /** Slug del negocio (para el mensaje de WhatsApp y el panel). */
  slug: string | null;
  cupoNumero: number | null;
  tramo: TramoPro | null;
  tramoEtiqueta: string;
  precioPactadoArs: number | null;
  precioPactadoHasta: string | null;
  precioEstandarArs: number;
  /** `escalonado` | `grandfathered` | `manual` | null. */
  origen: string | null;
  garantiaHasta: string | null;
  garantiaEstado: GarantiaEstado | null;
  canceladoEn: string | null;
  fechaInicio: string | null;
  fechaVisibleHasta: string | null;
  fechaVencimiento: string | null;
  esLifetime: boolean;
  estadoCobro: EstadoCobroPro;
}

const MS_POR_DIA = 86_400_000;

function objeto(valor: unknown): Record<string, unknown> | null {
  if (Array.isArray(valor)) return objeto(valor[0]);
  if (typeof valor === "object" && valor !== null) {
    return valor as Record<string, unknown>;
  }
  return null;
}

function texto(valor: unknown, max = 200): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim().slice(0, max);
  return limpio || null;
}

function numero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function enteroPositivo(valor: unknown): number | null {
  const n = numero(valor);
  return n !== null && Number.isInteger(n) && n >= 1 ? n : null;
}

function booleano(valor: unknown): boolean {
  return valor === true || valor === "true";
}

function fecha(valor: unknown): Date | null {
  if (typeof valor !== "string" || !valor.trim()) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

function normalizarTramo(valor: unknown): TramoPro | null {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= 4 ? (n as TramoPro) : null;
}

export function normalizarGarantiaEstado(
  valor: unknown,
): GarantiaEstado | null {
  return valor === "vigente" ||
    valor === "solicitada" ||
    valor === "aprobada" ||
    valor === "rechazada" ||
    valor === "vencida"
    ? valor
    : null;
}

export function normalizarEstadoCobro(valor: unknown): EstadoCobroPro {
  return valor === "al_dia" ||
    valor === "en_gracia" ||
    valor === "pendiente" ||
    valor === "garantia" ||
    valor === "cancelado"
    ? valor
    : "sin_suscripcion";
}

/**
 * Estado de cobro calculado con las fechas locales de la suscripción.
 * Prioridad: garantía solicitada → cancelación → vencimiento real → gracia.
 */
export function calcularEstadoCobro(
  datos: {
    garantiaEstado?: GarantiaEstado | null;
    canceladoEn?: string | null;
    fechaVisibleHasta?: string | null;
    fechaVencimiento?: string | null;
  },
  ahora: Date = new Date(),
): EstadoCobroPro {
  if (datos.garantiaEstado === "solicitada") return "garantia";
  if (datos.canceladoEn) return "cancelado";

  const corte = fecha(datos.fechaVencimiento);
  if (corte && corte.getTime() < ahora.getTime()) return "pendiente";

  const visible = fecha(datos.fechaVisibleHasta);
  if (visible && visible.getTime() < ahora.getTime()) return "en_gracia";

  return "al_dia";
}

/** Días completos que quedan de garantía (0 si ya venció o no hay fecha). */
export function diasGarantia(
  garantiaHasta: string | null | undefined,
  ahora: Date = new Date(),
): number {
  const fin = fecha(garantiaHasta);
  if (!fin) return 0;
  return Math.max(0, Math.ceil((fin.getTime() - ahora.getTime()) / MS_POR_DIA));
}

/** La garantía de 20 días sigue disponible para pedirla. */
export function puedePedirGarantia(
  datos: Pick<PlanProDatos, "garantiaEstado" | "garantiaHasta">,
  ahora: Date = new Date(),
): boolean {
  return datos.garantiaEstado === "vigente" && diasGarantia(datos.garantiaHasta, ahora) > 0;
}

/** La garantía ya pasó pero el estado sigue en `vigente` (sin cron). */
export function garantiaVencida(
  datos: Pick<PlanProDatos, "garantiaEstado" | "garantiaHasta">,
  ahora: Date = new Date(),
): boolean {
  return datos.garantiaEstado === "vigente" && diasGarantia(datos.garantiaHasta, ahora) === 0;
}

/**
 * Precio a mostrar: el pactado si existe; si no, el de lista del plan.
 * Nunca inventa un precio negativo o cero.
 */
export function precioMostrado(
  datos: PlanProDatos | null | undefined,
  precioPlan: number,
): number {
  const pactado = Number(datos?.precioPactadoArs);
  if (Number.isFinite(pactado) && pactado > 0) return pactado;
  const lista = Number(precioPlan);
  return Number.isFinite(lista) && lista > 0 ? lista : PRECIO_ESTANDAR_PRO;
}

/**
 * Parsea la fila de `suscripciones` (con `negocios(slug)` embebido).
 * Devuelve `null` si no hay negocio identificable.
 */
export function parsePlanPro(
  valor: unknown,
  ahora: Date = new Date(),
): PlanProDatos | null {
  const fila = objeto(valor);
  if (!fila) return null;

  const negocioId =
    texto(fila.negocio_id ?? fila.negocioId, 80) ?? null;
  if (!negocioId) return null;

  const relacion = objeto(fila.negocios);
  const slug = texto(relacion?.slug) ?? texto(fila.slug);

  const cupoNumero = enteroPositivo(fila.cupo_numero ?? fila.cupoNumero);
  const tramo = normalizarTramo(fila.tramo);
  const precioPactadoArs = (() => {
    const n = numero(fila.precio_pactado_ars ?? fila.precioPactadoArs);
    return n !== null && n > 0 ? n : null;
  })();
  const garantiaEstado = normalizarGarantiaEstado(
    fila.garantia_estado ?? fila.garantiaEstado,
  );
  const canceladoEn = texto(fila.cancelado_en ?? fila.canceladoEn);
  const fechaInicio = texto(fila.fecha_inicio ?? fila.fechaInicio);
  const fechaVisibleHasta = texto(
    fila.fecha_visible_hasta ?? fila.fechaVisibleHasta,
  );
  const fechaVencimiento = texto(
    fila.fecha_vencimiento ?? fila.fechaVencimiento,
  );

  return {
    negocioId,
    slug,
    cupoNumero,
    tramo,
    tramoEtiqueta: tramo ? etiquetaTramo(tramo) : "Tramo Pro",
    precioPactadoArs,
    precioPactadoHasta: texto(
      fila.precio_pactado_hasta ?? fila.precioPactadoHasta,
    ),
    precioEstandarArs: PRECIO_ESTANDAR_PRO,
    origen: texto(fila.precio_origen ?? fila.precioOrigen),
    garantiaHasta: texto(fila.garantia_hasta ?? fila.garantiaHasta),
    garantiaEstado,
    canceladoEn,
    fechaInicio,
    fechaVisibleHasta,
    fechaVencimiento,
    esLifetime: booleano(fila.es_lifetime ?? fila.esLifetime),
    estadoCobro: calcularEstadoCobro(
      {
        garantiaEstado,
        canceladoEn,
        fechaVisibleHasta,
        fechaVencimiento,
      },
      ahora,
    ),
  };
}
