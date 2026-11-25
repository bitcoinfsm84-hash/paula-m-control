/**
 * Evento promocional de la demo (Fase 91).
 *
 * El bloque "Black Friday" de `/demo` deja de ser un literal con IDs y precios
 * escritos a mano: ahora el evento vive en `promo.evento` del borrador de
 * `demo_catalogo` (columna que ya existía) y, si falta, se deriva del catálogo
 * vigente. Los precios promocionales NO se guardan: se calculan al vuelo con
 * el `%` del evento y el precio actual de cada producto, así nunca quedan
 * desfasados cuando se edita un precio.
 *
 * Módulo puro (sin React ni Supabase) para testear con `node --test`.
 */

import type { EventoPromocional, TipoEvento } from "./eventosCatalogo.ts";

export const EVENTO_DEMO_DIAS_MIN = 1;
export const EVENTO_DEMO_DIAS_MAX = 90;
export const EVENTO_DEMO_PRODUCTOS_MAX = 12;
export const EVENTO_DEMO_PRODUCTOS_SUGERIDOS = 4;
export const EVENTO_DEMO_PORCENTAJE_MAX = 90;

export const TIPOS_EVENTO_DEMO: readonly TipoEvento[] = [
  "black-friday",
  "cyber-monday",
  "liquidacion",
  "personalizado",
] as const;

export interface EventoDemoConfig {
  nombre: string;
  tipo: TipoEvento;
  /** Descuento mostrado en la insignia y usado para calcular el precio. */
  porcentaje: number;
  /** Días de vigencia desde hoy (el demo siempre queda "vigente"). */
  diasVigencia: number;
  mensaje: string;
  productoIds: string[];
}

export const EVENTO_DEMO_DEFAULT: EventoDemoConfig = {
  nombre: "Black Friday Demo",
  tipo: "black-friday",
  porcentaje: 25,
  diasVigencia: 10,
  mensaje: "Solo por tiempo limitado en la demo",
  productoIds: [],
};

/** Producto mínimo que necesitamos para armar el evento (demo o publicado). */
export interface ProductoEventoDemo {
  id: string;
  stock?: number | null;
  stock_actual?: number | null;
}

function texto(valor: unknown, max: number): string {
  return String(valor ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function entero(valor: unknown, min: number, max: number, porDefecto: number): number {
  const numero = Math.trunc(Number(valor));
  if (!Number.isFinite(numero)) return porDefecto;
  return Math.min(max, Math.max(min, numero));
}

function tipoDe(valor: unknown): TipoEvento {
  return TIPOS_EVENTO_DEMO.includes(valor as TipoEvento)
    ? (valor as TipoEvento)
    : EVENTO_DEMO_DEFAULT.tipo;
}

/** Suma días a una fecha `YYYY-MM-DD` sin corrimientos de zona horaria. */
export function sumarDias(iso: string, dias: number): string {
  const original = String(iso ?? "").trim();
  const base = new Date(`${original.slice(0, 10)}T00:00:00Z`);
  // Fecha inválida: se devuelve tal cual (nunca inventa una fecha).
  if (Number.isNaN(base.getTime())) return original;
  base.setUTCDate(base.getUTCDate() + Math.trunc(dias));
  return base.toISOString().slice(0, 10);
}

/** Normaliza lo que venga de `promo.evento` (tolerante a datos viejos). */
export function normalizarEventoDemo(valor: unknown): EventoDemoConfig {
  // Sin evento guardado se devuelven los valores por defecto completos.
  if (valor === null || valor === undefined) {
    return { ...EVENTO_DEMO_DEFAULT, productoIds: [] };
  }

  const fila =
    typeof valor === "object" && valor !== null
      ? (valor as Record<string, unknown>)
      : {};

  const ids = Array.isArray(fila.productoIds)
    ? fila.productoIds
        .map((id) => String(id ?? "").trim())
        .filter((id) => id.length > 0)
    : [];

  return {
    nombre: texto(fila.nombre, 60) || EVENTO_DEMO_DEFAULT.nombre,
    tipo: tipoDe(fila.tipo),
    porcentaje: entero(
      fila.porcentaje,
      0,
      EVENTO_DEMO_PORCENTAJE_MAX,
      EVENTO_DEMO_DEFAULT.porcentaje,
    ),
    diasVigencia: entero(
      fila.diasVigencia,
      EVENTO_DEMO_DIAS_MIN,
      EVENTO_DEMO_DIAS_MAX,
      EVENTO_DEMO_DEFAULT.diasVigencia,
    ),
    mensaje: texto(fila.mensaje, 160),
    productoIds: [...new Set(ids)].slice(0, EVENTO_DEMO_PRODUCTOS_MAX),
  };
}

/** Lee `promo.evento` del borrador/publicado; `null` si no existe. */
export function leerEventoDemoDePromo(
  promo: unknown,
): EventoDemoConfig | null {
  if (typeof promo !== "object" || promo === null) return null;
  const evento = (promo as { evento?: unknown }).evento;
  if (evento === undefined || evento === null) return null;
  if (typeof evento === "string" || typeof evento === "number") return null;
  return normalizarEventoDemo(evento);
}

function stockDe(producto: ProductoEventoDemo): number {
  const crudo = producto.stock_actual ?? producto.stock ?? 0;
  const numero = Number(crudo);
  return Number.isFinite(numero) ? Math.max(0, Math.trunc(numero)) : 0;
}

/**
 * Primeros productos con stock (o los primeros de la lista si nada tiene
 * stock). Nunca inventa IDs: siempre salen del catálogo recibido y no se
 * promociona un producto agotado si hay otros disponibles.
 */
export function productosSugeridosParaEvento(
  productos: readonly ProductoEventoDemo[],
  maximo = EVENTO_DEMO_PRODUCTOS_SUGERIDOS,
): string[] {
  const vistos = new Set<string>();
  const conStock: string[] = [];
  const resto: string[] = [];

  for (const producto of productos) {
    const id = String(producto?.id ?? "").trim();
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    if (stockDe(producto) > 0) conStock.push(id);
    else resto.push(id);
  }

  const ordenados = conStock.length > 0 ? conStock : resto;
  return ordenados.slice(0, Math.max(0, maximo));
}

/** Config del evento derivada del catálogo (sin `promo.evento` guardado). */
export function eventoDemoDerivado(
  productos: readonly ProductoEventoDemo[],
  base: Partial<EventoDemoConfig> = {},
): EventoDemoConfig {
  const config = { ...EVENTO_DEMO_DEFAULT, ...base };
  const ids = config.productoIds.length > 0
    ? config.productoIds
    : productosSugeridosParaEvento(productos);

  return normalizarEventoDemo({ ...config, productoIds: ids });
}

/** IDs del evento que ya no existen en el catálogo. */
export function productosHuerfanos(
  config: EventoDemoConfig,
  productos: readonly ProductoEventoDemo[],
): string[] {
  const disponibles = new Set(productos.map((p) => String(p?.id ?? "").trim()));
  return config.productoIds.filter((id) => !disponibles.has(id));
}

/** Quita del evento los IDs que ya no existen en el catálogo. */
export function podarEventoDemo(
  config: EventoDemoConfig,
  productos: readonly ProductoEventoDemo[],
): EventoDemoConfig {
  const disponibles = new Set(productos.map((p) => String(p?.id ?? "").trim()));
  return {
    ...config,
    productoIds: config.productoIds.filter((id) => disponibles.has(id)),
  };
}

/** Fecha de vencimiento mostrada en el bloque. */
export function vencimientoEventoDemo(
  config: Pick<EventoDemoConfig, "diasVigencia">,
  hoyISO: string,
): string {
  return sumarDias(hoyISO, config.diasVigencia);
}

/**
 * Evento listo para `EventosCatalogo` en la demo.
 *
 * - Usa `promo.evento` del publicado; si no hay, deriva uno del catálogo.
 * - Poda IDs inexistentes (nunca apunta a un producto que no está).
 * - `precio_promocional: null` a propósito: la tarjeta lo calcula con el `%`
 *   y el precio vigente, así editar un precio no deja precios congelados.
 */
export function eventoPublicoDemo(
  publicado:
    | {
        promo?: unknown;
        productos?: readonly ProductoEventoDemo[] | null;
      }
    | null
    | undefined,
  hoyISO: string,
): EventoPromocional | null {
  const productos = Array.isArray(publicado?.productos)
    ? publicado!.productos!
    : [];

  const guardado = leerEventoDemoDePromo(publicado?.promo);
  const config = podarEventoDemo(
    guardado ?? eventoDemoDerivado(productos),
    productos,
  );

  if (config.productoIds.length === 0) return null;

  return {
    evento_id: "demo-evento",
    nombre: config.nombre,
    tipo: config.tipo,
    fecha_inicio: String(hoyISO).slice(0, 10),
    fecha_fin: vencimientoEventoDemo(config, hoyISO),
    porcentaje_descuento:
      config.porcentaje > 0 ? config.porcentaje : null,
    mensaje: config.mensaje || null,
    productos: config.productoIds.map((producto_id) => ({
      producto_id,
      precio_promocional: null,
    })),
    slug: "demo",
  };
}
