/**
 * Tráfico del catálogo (Fase 83).
 *
 * Módulo puro (sin React ni Supabase) para poder testearlo con `node --test`.
 * Convierte la respuesta JSONB de `trafico_catalogo_admin` /
 * `admin_trafico_saas` a un modelo estable y calcula las tasas del embudo.
 *
 * Los datos son contadores agregados por día: no hay eventos, IP ni datos del
 * visitante. Si falta la Fase 83, los parsers devuelven `null` y la UI oculta
 * el bloque (nunca rompe la pantalla).
 */

export const EVENTOS_TRAFICO = [
  "visita",
  "vista",
  "click_whatsapp",
  "click_compartir",
] as const;

export type EventoTrafico = (typeof EVENTOS_TRAFICO)[number];

export const DIAS_TRAFICO = [7, 30] as const;

export type DiasTrafico = (typeof DIAS_TRAFICO)[number];

export interface TotalesTrafico {
  visitas: number;
  vistasProducto: number;
  clicsWhatsapp: number;
  clicsCompartir: number;
  clics: number;
  ventas: number;
}

export interface PuntoTrafico {
  dia: string;
  visitas: number;
  vistasProducto: number;
  clicsWhatsapp: number;
  clicsCompartir: number;
}

export interface ProductoVisto {
  productoId: string;
  nombre: string;
  categoria: string | null;
  imagenUrl: string | null;
  precioVenta: number;
  vistas: number;
}

export interface NegocioVisto {
  negocioId: string;
  nombre: string;
  visitas: number;
  clics: number;
}

export interface TraficoAdmin {
  dias: number;
  desde: string | null;
  totales: TotalesTrafico;
  serie: PuntoTrafico[];
  topProductos: ProductoVisto[];
}

export interface TraficoSuperadmin {
  dias: number;
  desde: string | null;
  totales: TotalesTrafico;
  serie: PuntoTrafico[];
  topNegocios: NegocioVisto[];
}

export interface EmbudoTrafico {
  /** Vistas de producto por visita (0 si no hubo visitas). */
  vistasPorVisita: number;
  /** Clics de WhatsApp por vista (0 si no hubo vistas). */
  clicsPorVista: number;
  /** Ventas por clic de WhatsApp (0 si no hubo clics). */
  ventasPorClic: number;
}

export function esEventoTrafico(valor: unknown): valor is EventoTrafico {
  return typeof valor === "string" && (EVENTOS_TRAFICO as readonly string[]).includes(valor);
}

function objeto(valor: unknown): Record<string, unknown> | null {
  if (typeof valor === "object" && valor !== null && !Array.isArray(valor)) {
    return valor as Record<string, unknown>;
  }
  return null;
}

/** Tolera jsonb como objeto, como string JSON o envuelto en un array. */
function raiz(valor: unknown): Record<string, unknown> | null {
  if (typeof valor === "string") {
    try {
      return raiz(JSON.parse(valor));
    } catch {
      return null;
    }
  }
  if (Array.isArray(valor)) return raiz(valor[0] ?? null);
  return objeto(valor);
}

function numero(valor: unknown): number {
  const n = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function dia(valor: unknown): string | null {
  const limpio = texto(valor);
  return limpio && /^\d{4}-\d{2}-\d{2}$/.test(limpio) ? limpio : null;
}

function punto(valor: unknown): PuntoTrafico | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const fecha = dia(fila.dia);
  if (!fecha) return null;
  return {
    dia: fecha,
    visitas: numero(fila.visitas),
    vistasProducto: numero(fila.vistas_producto ?? fila.vistasProducto),
    clicsWhatsapp: numero(fila.clics_whatsapp ?? fila.clicsWhatsapp),
    clicsCompartir: numero(fila.clics_compartir ?? fila.clicsCompartir),
  };
}

function productoVisto(valor: unknown): ProductoVisto | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const productoId = texto(fila.producto_id ?? fila.productoId);
  if (!productoId) return null;
  return {
    productoId,
    nombre: texto(fila.nombre) ?? "Producto",
    categoria: texto(fila.categoria),
    imagenUrl: texto(fila.imagen_url ?? fila.imagenUrl),
    precioVenta: numero(fila.precio_venta ?? fila.precioVenta),
    vistas: numero(fila.vistas),
  };
}

function negocioVisto(valor: unknown): NegocioVisto | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const negocioId = texto(fila.negocio_id ?? fila.negocioId);
  if (!negocioId) return null;
  return {
    negocioId,
    nombre: texto(fila.nombre) ?? "Negocio",
    visitas: numero(fila.visitas),
    clics: numero(fila.clics),
  };
}

function totales(valor: unknown): TotalesTrafico {
  const fila = objeto(valor);
  const visitas = numero(fila?.visitas);
  const vistasProducto = numero(fila?.vistas_producto ?? fila?.vistasProducto);
  const clicsWhatsapp = numero(fila?.clics_whatsapp ?? fila?.clicsWhatsapp);
  const clicsCompartir = numero(fila?.clics_compartir ?? fila?.clicsCompartir);
  return {
    visitas,
    vistasProducto,
    clicsWhatsapp,
    clicsCompartir,
    clics: clicsWhatsapp + clicsCompartir,
    ventas: numero(fila?.ventas),
  };
}

function lista<T>(valor: unknown, convertir: (item: unknown) => T | null): T[] {
  if (!Array.isArray(valor)) return [];
  return valor.map(convertir).filter((item): item is T => item !== null);
}

function base(valor: unknown): {
  cuerpo: Record<string, unknown>;
  dias: number;
  desde: string | null;
  serie: PuntoTrafico[];
  totales: TotalesTrafico;
} | null {
  const cuerpo = raiz(valor);
  if (!cuerpo || cuerpo.ok === false) return null;
  // Sin `totales` la respuesta no es del contrato: mejor ocultar el bloque.
  if (!objeto(cuerpo.totales)) return null;
  const dias = numero(cuerpo.dias);
  return {
    cuerpo,
    dias: dias > 0 ? dias : 30,
    desde: dia(cuerpo.desde),
    serie: lista(cuerpo.serie, punto).sort((a, b) => (a.dia < b.dia ? -1 : 1)),
    totales: totales(cuerpo.totales),
  };
}

export function parseTraficoAdmin(valor: unknown): TraficoAdmin | null {
  const datos = base(valor);
  if (!datos) return null;
  return {
    dias: datos.dias,
    desde: datos.desde,
    totales: datos.totales,
    serie: datos.serie,
    topProductos: lista(datos.cuerpo.top_productos ?? datos.cuerpo.topProductos, productoVisto),
  };
}

export function parseTraficoSuperadmin(valor: unknown): TraficoSuperadmin | null {
  const datos = base(valor);
  if (!datos) return null;
  return {
    dias: datos.dias,
    desde: datos.desde,
    totales: datos.totales,
    serie: datos.serie,
    topNegocios: lista(datos.cuerpo.top_negocios ?? datos.cuerpo.topNegocios, negocioVisto),
  };
}

/** Parte sobre total, redondeada a 4 decimales. `null` si el total es 0. */
export function tasaConversion(parte: number, total: number): number | null {
  if (!Number.isFinite(parte) || !Number.isFinite(total) || total <= 0) return null;
  return Math.round((parte / total) * 10000) / 10000;
}

export function resumenEmbudo(totales: TotalesTrafico): EmbudoTrafico {
  return {
    vistasPorVisita: tasaConversion(totales.vistasProducto, totales.visitas) ?? 0,
    clicsPorVista: tasaConversion(totales.clicsWhatsapp, totales.vistasProducto) ?? 0,
    ventasPorClic: tasaConversion(totales.ventas, totales.clicsWhatsapp) ?? 0,
  };
}

/** Valor máximo de una métrica de la serie (para escalar barras). */
export function maximoSerie(
  serie: readonly PuntoTrafico[],
  clave: keyof Omit<PuntoTrafico, "dia">,
): number {
  return serie.reduce((tope, puntoSerie) => Math.max(tope, puntoSerie[clave]), 0);
}

/** Porcentaje legible: `12,3 %` (o `—` si no hay base). */
export function formatearTasa(valor: number | null): string {
  if (valor == null || !Number.isFinite(valor)) return "—";
  return `${(valor * 100).toLocaleString("es-AR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} %`;
}

/** Día corto para el eje: `12/11`. */
export function etiquetaDia(dia: string): string {
  const [, mes, fecha] = dia.split("-");
  return mes && fecha ? `${fecha}/${mes}` : dia;
}
