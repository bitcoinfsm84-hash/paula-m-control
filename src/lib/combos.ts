// Imports relativos: se testea con node --test (sin alias `@/`).
import {
  precioCatalogo,
  preciosProducto,
  type ProductoCatalogo,
} from "./catalogo.ts";

/**
 * Combos del catálogo (Fase 58).
 *
 * El combo es **descriptivo**: agrupa productos base (con descuento) y permite
 * sumar extras a precio de lista. No crea ventas ni toca stock.
 */

export const MAX_DESCUENTO_COMBO = 50;

/** Ítem tal como lo devuelve la RPC pública. */
export interface ItemComboCatalogo {
  producto_id: string;
  nombre: string;
  categoria: string | null;
  precio_venta: number;
  precio_oferta?: number | null;
  precio_cuotas?: number | null;
  cantidad_cuotas?: number | null;
  imagen_url?: string | null;
  codigo?: string | null;
  slug?: string | null;
  stock_actual: number;
  cantidad: number;
}

export interface ComboCatalogo {
  id: string;
  slug: string | null;
  nombre: string;
  descripcion: string | null;
  imagen_url: string | null;
  etiqueta: string | null;
  descuento_pct: number;
  items: ItemComboCatalogo[];
}

export interface LineaCombo {
  producto: ProductoCatalogo;
  cantidad: number;
  /** `true` = ítem base del combo (con descuento); `false` = extra. */
  base: boolean;
}

export interface TotalCombo {
  subtotalBase: number;
  subtotalExtras: number;
  descuento: number;
  total: number;
  unidades: number;
}

function redondear(valor: number): number {
  return Math.round(valor * 100) / 100;
}

function stockDe(producto: ProductoCatalogo): number {
  const stock = Number(producto.stock_actual);
  return Number.isFinite(stock) ? Math.max(0, Math.trunc(stock)) : 0;
}

/** Normaliza el % de descuento a 0..50 (nunca negativo ni > 50). */
export function descuentoValido(valor: number | null | undefined): number {
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero <= 0) return 0;
  return Math.min(MAX_DESCUENTO_COMBO, Math.round(numero * 100) / 100);
}

/** Convierte el combo de la RPC en líneas contra el catálogo fresco. */
export function lineasDesdeCombo(
  combo: Pick<ComboCatalogo, "items">,
  catalogo: readonly ProductoCatalogo[],
): LineaCombo[] {
  const porId = new Map(catalogo.map((producto) => [producto.id, producto]));
  const lineas: LineaCombo[] = [];

  for (const item of combo.items ?? []) {
    const producto = porId.get(item.producto_id);
    if (!producto) continue;
    const stock = stockDe(producto);
    if (stock <= 0) continue;
    lineas.push({
      producto,
      cantidad: Math.min(Math.max(1, item.cantidad), stock),
      base: true,
    });
  }

  return lineas;
}

/** Totales del combo: descuento sólo sobre los ítems base. */
export function totalCombo(
  lineas: readonly LineaCombo[],
  descuentoPct: number | null | undefined,
): TotalCombo {
  const pct = descuentoValido(descuentoPct);
  let base = 0;
  let extras = 0;
  let unidades = 0;

  for (const linea of lineas) {
    const cantidad = Math.max(0, Math.trunc(Number(linea.cantidad) || 0));
    if (cantidad === 0) continue;
    const precio = preciosProducto(linea.producto).contadoVigente * cantidad;
    unidades += cantidad;
    if (linea.base) base += precio;
    else extras += precio;
  }

  const descuento = redondear((base * pct) / 100);

  return {
    subtotalBase: redondear(base),
    subtotalExtras: redondear(extras),
    descuento,
    total: redondear(base - descuento + extras),
    unidades,
  };
}

/** Agrega un extra (o suma cantidad si ya existe); respeta el stock. */
export function agregarExtra(
  lineas: readonly LineaCombo[],
  producto: ProductoCatalogo,
): LineaCombo[] {
  const stock = stockDe(producto);
  if (stock <= 0) return [...lineas];

  const existente = lineas.find((linea) => linea.producto.id === producto.id);
  if (existente) {
    const nueva = Math.min(stock, existente.cantidad + 1);
    if (nueva === existente.cantidad) return [...lineas];
    return lineas.map((linea) =>
      linea.producto.id === producto.id ? { ...linea, cantidad: nueva } : linea,
    );
  }

  return [...lineas, { producto, cantidad: 1, base: false }];
}

/** Fija la cantidad de una línea (1..stock). */
export function ajustarLinea(
  lineas: readonly LineaCombo[],
  productoId: string,
  cantidad: number,
): LineaCombo[] {
  return lineas.map((linea) => {
    if (linea.producto.id !== productoId) return linea;
    const tope = Math.max(1, stockDe(linea.producto));
    const pedida = Math.trunc(Number(cantidad));
    const nueva = Math.min(tope, Math.max(1, Number.isFinite(pedida) ? pedida : 1));
    return { ...linea, cantidad: nueva };
  });
}

/** Quita una línea (base o extra). */
export function quitarLinea(
  lineas: readonly LineaCombo[],
  productoId: string,
): LineaCombo[] {
  return lineas.filter((linea) => linea.producto.id !== productoId);
}

/** Productos del catálogo que todavía no están en el combo. */
export function disponiblesParaAgregar(
  lineas: readonly LineaCombo[],
  catalogo: readonly ProductoCatalogo[],
): ProductoCatalogo[] {
  const ids = new Set(lineas.map((linea) => linea.producto.id));
  return catalogo.filter(
    (producto) => !ids.has(producto.id) && stockDe(producto) > 0,
  );
}

/**
 * Mensaje de consulta del combo (WhatsApp).
 *
 * Detalla base y extras, subtotal, descuento y total. Sin datos sensibles.
 */
export function mensajeCombo(opciones: {
  combo: Pick<ComboCatalogo, "nombre" | "descuento_pct">;
  lineas: readonly LineaCombo[];
  negocio: { nombre_negocio: string };
  vendedor?: { nombre?: string | null } | null;
  referenciaInterna?: string | null;
  url: string;
}): string {
  const { combo, lineas, negocio, vendedor, url } = opciones;
  const nombre =
    (vendedor?.nombre ?? "").trim() || (negocio.nombre_negocio ?? "").trim();
  const saludo = nombre ? `¡Hola ${nombre}!` : "¡Hola!";
  const pct = descuentoValido(combo.descuento_pct);
  const totales = totalCombo(lineas, pct);

  const base = lineas
    .filter((linea) => linea.base && linea.cantidad > 0)
    .map(
      (linea) =>
        `• ${linea.cantidad} × ${linea.producto.nombre.trim().slice(0, 80)} — ${precioCatalogo(
          preciosProducto(linea.producto).contadoVigente * linea.cantidad,
        )}`,
    );
  const extras = lineas
    .filter((linea) => !linea.base && linea.cantidad > 0)
    .map(
      (linea) =>
        `• ${linea.cantidad} × ${linea.producto.nombre.trim().slice(0, 80)} — ${precioCatalogo(
          preciosProducto(linea.producto).contadoVigente * linea.cantidad,
        )} (extra)`,
    );

  const partes = [
    `${saludo} Quiero consultar este combo:`,
    "",
    `Combo ${combo.nombre.trim().slice(0, 80)}${pct > 0 ? ` (−${pct}% en los productos del combo)` : ""}`,
    "",
    ...base,
  ];

  if (extras.length > 0) {
    partes.push("", "Extras a precio de lista:", ...extras);
  }

  partes.push(
    "",
    `Subtotal: ${precioCatalogo(totales.subtotalBase)}`,
  );
  if (totales.descuento > 0) {
    partes.push(`Descuento del combo: −${precioCatalogo(totales.descuento)}`);
  }
  if (totales.subtotalExtras > 0) {
    partes.push(`Extras: ${precioCatalogo(totales.subtotalExtras)}`);
  }
  partes.push(`Total: ${precioCatalogo(totales.total)}`);

  const interna = String(opciones.referenciaInterna ?? "").trim();
  if (interna) {
    partes.push("", `Link de: ${interna}`);
  }
  if (url.trim()) {
    partes.push("", `Link del catálogo: ${url.trim()}`);
  }

  return partes.join("\n");
}
