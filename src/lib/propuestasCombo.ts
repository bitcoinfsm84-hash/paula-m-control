import {
  preciosProducto,
  type ProductoCatalogo,
} from "./catalogo.ts";

/** Descuento sugerido para una propuesta de combo; la dueña puede cambiarlo. */
export const DESCUENTO_COMBO_SUGERIDO = 10;

export interface ItemSeleccionPropuesta {
  producto: Pick<
    ProductoCatalogo,
    "id" | "nombre" | "precio_venta" | "precio_oferta" | "stock_actual"
  >;
  cantidad: number;
}

export interface ResumenPropuestaCombo {
  unidades: number;
  productos: number;
  subtotal: number;
  descuentoPct: number;
  descuento: number;
  total: number;
  texto: string;
}

function redondear(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

function precioUnitario(producto: ItemSeleccionPropuesta["producto"]): number {
  return preciosProducto(producto).contadoVigente;
}

/** Nombre corto y legible para el borrador que recibe la dueña. */
export function nombrePropuestoCombo(
  items: readonly ItemSeleccionPropuesta[],
  maximo = 120,
): string {
  const nombres = [
    ...new Set(
      items
        .map((item) => String(item.producto.nombre ?? "").trim())
        .filter(Boolean),
    ),
  ];
  const base = nombres.slice(0, 3).join(" + ");
  const restantes = nombres.length - 3;
  return `Combo: ${base}${restantes > 0 ? ` + ${restantes} más` : ""}`.slice(
    0,
    maximo,
  );
}

/** Totales estimados de la selección; no crea venta ni reserva stock. */
export function resumenPropuestaCombo(
  items: readonly ItemSeleccionPropuesta[],
  descuentoPct = DESCUENTO_COMBO_SUGERIDO,
): ResumenPropuestaCombo {
  const valido = Math.min(50, Math.max(0, Number(descuentoPct) || 0));
  let subtotal = 0;
  let unidades = 0;
  let productos = 0;

  for (const item of items) {
    const cantidad = Math.max(0, Math.trunc(Number(item.cantidad) || 0));
    if (!cantidad) continue;
    productos += 1;
    unidades += cantidad;
    subtotal += precioUnitario(item.producto) * cantidad;
  }

  subtotal = redondear(subtotal);
  const descuento = redondear((subtotal * valido) / 100);
  const total = redondear(subtotal - descuento);

  return {
    unidades,
    productos,
    subtotal,
    descuentoPct: valido,
    descuento,
    total,
    texto: `${productos} producto${productos === 1 ? "" : "s"} · ${unidades} unidad${
      unidades === 1 ? "" : "es"
    } · ${valido}% sugerido`,
  };
}

/**
 * Valida el borrador antes de guardarlo o publicarlo. La disponibilidad se
 * calcula contra stock real; la imagen es opcional para guardar y puede
 * asignarse después desde el panel.
 */
export function validarBorradorCombo(datos: {
  items: readonly ItemSeleccionPropuesta[];
  productos: readonly (Pick<
    ProductoCatalogo,
    "id" | "stock_actual"
  > & { activo?: boolean })[];
  descuentoPct?: number;
  imagenUrl?: string | null;
}): {
  ok: boolean;
  error?: string;
  items: ItemSeleccionPropuesta[];
  descuentoPct: number;
  imagenUrl: string | null;
  subtotal: number;
} {
  const porId = new Map(datos.productos.map((producto) => [producto.id, producto]));
  const vistos = new Set<string>();
  const items: ItemSeleccionPropuesta[] = [];

  for (const item of datos.items) {
    const producto = porId.get(item.producto.id);
    const cantidad = Math.max(1, Math.trunc(Number(item.cantidad) || 1));
    if (!producto) {
      return { ok: false, error: "Uno de los productos ya no está disponible.", items: [], descuentoPct: 0, imagenUrl: null, subtotal: 0 };
    }
    if (vistos.has(producto.id)) {
      return { ok: false, error: "No repitas productos en el combo.", items: [], descuentoPct: 0, imagenUrl: null, subtotal: 0 };
    }
    if (!producto || producto.activo === false || Number(producto.stock_actual) < cantidad) {
      return { ok: false, error: `No hay stock suficiente de ${item.producto.nombre}.`, items: [], descuentoPct: 0, imagenUrl: null, subtotal: 0 };
    }
    vistos.add(producto.id);
    items.push({ ...item, cantidad });
  }

  if (items.length < 2) {
    return { ok: false, error: "El combo necesita al menos 2 productos distintos.", items: [], descuentoPct: 0, imagenUrl: null, subtotal: 0 };
  }

  const resumen = resumenPropuestaCombo(items, datos.descuentoPct);
  return {
    ok: true,
    items,
    descuentoPct: resumen.descuentoPct,
    imagenUrl: String(datos.imagenUrl ?? "").trim() || null,
    subtotal: resumen.subtotal,
  };
}

/** Texto breve para el bloque público / consulta; no es una venta. */
export function textoPropuestaCombo(
  items: readonly ItemSeleccionPropuesta[],
): string {
  const resumen = resumenPropuestaCombo(items);
  return `Propuesta de combo: ${resumen.texto}. El catálogo no cobra: la dueña revisa stock, imagen y descuento antes de publicarlo.`;
}
