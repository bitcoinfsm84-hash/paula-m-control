import type {
  DevolucionItemVenta,
  Venta,
  VentaItem,
} from "../types/models.ts";

/**
 * Devoluciones de ventas (Fase 90).
 *
 * Módulo puro (sin React, Dexie ni Supabase) para testear con `node --test`.
 * Reglas:
 * - La venta y sus items/pagos/cuotas NUNCA se borran.
 * - Se devuelve por item; `estado = 'devuelta'` sólo cuando se devolvió todo.
 * - `devuelto_total` descuenta del total mostrado de la venta.
 */

export const MOTIVO_MIN = 3;
export const MOTIVO_MAX = 200;

export interface ItemDevolvible {
  ventaItemId: string;
  productoId: string | null;
  nombre: string;
  cantidadVendida: number;
  cantidadDevuelta: number;
  cantidadDisponible: number;
  precioUnitario: number;
}

export interface ItemDevolucionPedido {
  ventaItemId: string;
  cantidad: number;
}

export type ResultadoValidacionDevolucion =
  | { ok: true; items: ItemDevolucionPedido[]; motivo: string }
  | { ok: false; error: string };

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function redondear2(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/** Entradas válidas guardadas en la venta (tolera JSON roto o viejo). */
export function entradasDevolucion(
  venta: Pick<Venta, "devolucion_items"> | null | undefined,
): DevolucionItemVenta[] {
  const crudas = venta?.devolucion_items;
  if (!Array.isArray(crudas)) return [];

  const salida: DevolucionItemVenta[] = [];
  for (const cruda of crudas) {
    if (typeof cruda !== "object" || cruda === null) continue;
    const fila = cruda as unknown as Record<string, unknown>;
    const ventaItemId = String(fila.venta_item_id ?? "").trim();
    const cantidad = Math.trunc(numero(fila.cantidad));
    if (!ventaItemId || cantidad <= 0) continue;
    salida.push({
      clave:
        typeof fila.clave === "string" && fila.clave ? fila.clave : null,
      fecha: String(fila.fecha ?? ""),
      autor:
        typeof fila.autor === "string" && fila.autor ? fila.autor : null,
      motivo: String(fila.motivo ?? ""),
      venta_item_id: ventaItemId,
      producto_id:
        typeof fila.producto_id === "string" && fila.producto_id
          ? fila.producto_id
          : null,
      cantidad,
      subtotal:
        Number.isFinite(Number(fila.subtotal)) && Number(fila.subtotal) > 0
          ? Number(fila.subtotal)
          : null,
    });
  }
  return salida;
}

export function cantidadDevuelta(
  venta: Pick<Venta, "devolucion_items"> | null | undefined,
  ventaItemId: string,
): number {
  const id = String(ventaItemId ?? "").trim();
  if (!id) return 0;
  return entradasDevolucion(venta)
    .filter((entrada) => entrada.venta_item_id === id)
    .reduce((total, entrada) => total + entrada.cantidad, 0);
}

/** Items de la venta con lo que todavía se puede devolver. */
export function itemsDevolvibles(
  venta: Pick<Venta, "devolucion_items"> | null | undefined,
  items: readonly VentaItem[],
): ItemDevolvible[] {
  return items.map((item) => {
    const vendida = Math.max(0, Math.trunc(numero(item.cantidad)));
    const devuelta = Math.min(vendida, cantidadDevuelta(venta, item.id));
    return {
      ventaItemId: item.id,
      productoId: item.producto_id ?? null,
      nombre: item.nombre_producto || "Producto",
      cantidadVendida: vendida,
      cantidadDevuelta: devuelta,
      cantidadDisponible: Math.max(0, vendida - devuelta),
      precioUnitario: numero(item.precio_unitario),
    };
  });
}

/**
 * Valida una devolución y devuelve sólo los items con cantidad > 0.
 * No toca red: la RPC vuelve a validar contra la base.
 */
export function validarDevolucion(entrada: {
  venta: Pick<Venta, "estado" | "devolucion_items">;
  ventaItems: readonly VentaItem[];
  items: readonly ItemDevolucionPedido[];
  motivo: string;
}): ResultadoValidacionDevolucion {
  const motivo = String(entrada.motivo ?? "").trim();
  if (motivo.length < MOTIVO_MIN) {
    return { ok: false, error: "Contá el motivo de la devolución (mínimo 3 letras)." };
  }
  if (motivo.length > MOTIVO_MAX) {
    return {
      ok: false,
      error: `El motivo no puede superar los ${MOTIVO_MAX} caracteres.`,
    };
  }

  if (ventaSinEfecto(entrada.venta)) {
    return { ok: false, error: "Esta venta ya está cancelada o devuelta." };
  }

  const disponibles = new Map(
    itemsDevolvibles(entrada.venta, entrada.ventaItems).map((item) => [
      item.ventaItemId,
      item,
    ]),
  );
  const vistos = new Set<string>();
  const pedidos: ItemDevolucionPedido[] = [];

  for (const item of entrada.items) {
    const id = String(item.ventaItemId ?? "").trim();
    if (!id || vistos.has(id)) {
      return { ok: false, error: "Hay items repetidos en la devolución." };
    }
    vistos.add(id);

    const vendible = disponibles.get(id);
    if (!vendible) {
      return { ok: false, error: "Uno de los items no pertenece a esta venta." };
    }

    const cantidad = Math.trunc(numero(item.cantidad));
    if (cantidad <= 0) continue;
    if (cantidad > vendible.cantidadDisponible) {
      return {
        ok: false,
        error: `No podés devolver más de ${vendible.cantidadDisponible} de ${vendible.nombre}.`,
      };
    }
    pedidos.push({ ventaItemId: id, cantidad });
  }

  if (pedidos.length === 0) {
    return { ok: false, error: "Elegí al menos una unidad para devolver." };
  }

  return { ok: true, items: pedidos, motivo };
}

export function ventaSinEfecto(
  venta: Pick<Venta, "estado"> | null | undefined,
): boolean {
  return venta?.estado === "cancelada" || venta?.estado === "devuelta";
}

/** Total que sigue contando: total original menos lo devuelto. */
export function totalNetoVenta(
  venta: Pick<Venta, "total" | "devuelto_total">,
): number {
  const total = numero(venta.total);
  const devuelto = Math.max(0, numero(venta.devuelto_total));
  return redondear2(Math.max(0, total - devuelto));
}

export function esDevolucionTotal(
  venta: Pick<Venta, "devolucion_total" | "estado">,
): boolean {
  return venta.devolucion_total === true || venta.estado === "devuelta";
}

export interface GrupoDevolucion {
  clave: string;
  fecha: string;
  autor: string | null;
  motivo: string;
  cantidad: number;
  subtotal: number;
  items: DevolucionItemVenta[];
}

/** Agrupa las entradas por evento (clave) para mostrarlas en el informe. */
export function agruparDevoluciones(
  venta: Pick<Venta, "devolucion_items">,
): GrupoDevolucion[] {
  const grupos = new Map<string, GrupoDevolucion>();

  for (const entrada of entradasDevolucion(venta)) {
    const clave =
      entrada.clave?.trim() ||
      `${entrada.fecha}|${entrada.autor ?? ""}|${entrada.motivo}`;
    const actual = grupos.get(clave);
    if (!actual) {
      grupos.set(clave, {
        clave,
        fecha: entrada.fecha,
        autor: entrada.autor ?? null,
        motivo: entrada.motivo,
        cantidad: entrada.cantidad,
        subtotal: entrada.subtotal ?? 0,
        items: [entrada],
      });
      continue;
    }
    actual.cantidad += entrada.cantidad;
    actual.subtotal = redondear2(actual.subtotal + (entrada.subtotal ?? 0));
    actual.items.push(entrada);
  }

  return [...grupos.values()].sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
}
