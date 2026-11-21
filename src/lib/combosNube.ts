import { getSupabaseClient, getSupabaseSession } from "@/lib/supabase/client";
import { getSupabasePublico } from "@/lib/supabase/publico";
import { fechaHoyLocal } from "@/lib/producto";
import type { ComboCatalogo, ItemComboCatalogo } from "@/lib/combos";

/**
 * Combos del catálogo (Fase 58).
 *
 * - Lectura pública: RPC `catalogo_combos` (anon), sin datos privados.
 * - CRUD del panel: Supabase directo (**sin Dexie ni sync**), sólo admin o
 *   empleado con permiso de productos.
 */

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function comoObjeto(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number {
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : 0;
}

function esFuncionInexistente(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const mensaje = String(error.message ?? "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

function parseItem(valor: unknown): ItemComboCatalogo | null {
  const fila = comoObjeto(valor);
  if (!fila) return null;
  const productoId = texto(fila.producto_id);
  const nombre = texto(fila.nombre);
  if (!productoId || !nombre) return null;

  return {
    producto_id: productoId,
    nombre,
    categoria: texto(fila.categoria),
    precio_venta: numero(fila.precio_venta),
    precio_oferta: fila.precio_oferta === null ? null : numero(fila.precio_oferta),
    precio_cuotas: fila.precio_cuotas === null ? null : numero(fila.precio_cuotas),
    cantidad_cuotas:
      fila.cantidad_cuotas === null ? null : numero(fila.cantidad_cuotas),
    imagen_url: texto(fila.imagen_url),
    codigo: texto(fila.codigo),
    slug: texto(fila.slug),
    stock_actual: Math.max(0, Math.trunc(numero(fila.stock_actual))),
    cantidad: Math.min(99, Math.max(1, Math.trunc(numero(fila.cantidad)))),
  };
}

export function parseCombo(valor: unknown): ComboCatalogo | null {
  const fila = comoObjeto(valor);
  if (!fila) return null;
  const id = texto(fila.id);
  const nombre = texto(fila.nombre);
  if (!id || !nombre) return null;

  const items = Array.isArray(fila.items)
    ? fila.items
        .map(parseItem)
        .filter((item): item is ItemComboCatalogo => item !== null)
    : [];

  return {
    id,
    slug: texto(fila.slug),
    nombre,
    descripcion: texto(fila.descripcion),
    imagen_url: texto(fila.imagen_url),
    etiqueta: texto(fila.etiqueta),
    descuento_pct: Math.min(50, Math.max(0, numero(fila.descuento_pct))),
    items,
  };
}

/* -------------------------------------------------------------------------- */
/* Lectura pública                                                            */
/* -------------------------------------------------------------------------- */

export type EstadoCombos =
  | { estado: "ok"; combos: ComboCatalogo[] }
  | { estado: "no_sql" }
  | { estado: "error"; error: string };

/** Combos activos y disponibles del catálogo público. */
export async function consultarCombosPublicos(
  slug: string,
): Promise<EstadoCombos> {
  const cliente = getSupabasePublico();
  if (!cliente) return { estado: "no_sql" };

  try {
    const { data, error } = await cliente.rpc("catalogo_combos", {
      p_slug: slug,
    });

    if (error) {
      return esFuncionInexistente(error)
        ? { estado: "no_sql" }
        : { estado: "error", error: error.message };
    }

    const fila = comoObjeto(Array.isArray(data) ? data[0] : data);
    if (!fila) return { estado: "ok", combos: [] };
    const lista = Array.isArray(fila.combos) ? fila.combos : [];

    return {
      estado: "ok",
      combos: lista
        .map(parseCombo)
        .filter((combo): combo is ComboCatalogo => combo !== null),
    };
  } catch (fallo) {
    return {
      estado: "error",
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

/* -------------------------------------------------------------------------- */
/* CRUD del panel (staff)                                                     */
/* -------------------------------------------------------------------------- */

export interface ComboAdmin {
  id: string;
  slug: string | null;
  nombre: string;
  descripcion: string | null;
  imagenUrl: string | null;
  etiqueta: string | null;
  descuentoPct: number;
  activo: boolean;
  items: Array<{ productoId: string; cantidad: number; orden: number }>;
  /** 3.1: estado real en el catálogo público (null si no se pudo verificar). */
  estado: EstadoPublicacion | null;
}

export type MotivoNoPublicado =
  | "falta_en_nube"
  | "inactivo"
  | "oculto"
  | "sin_stock"
  | "menos_de_2";

export interface EstadoPublicacion {
  itemsEnNube: number;
  itemsDisponibles: number;
  publicado: boolean;
  motivo: MotivoNoPublicado | null;
}

/** Texto corto para explicar por qué un combo no está publicado. */
export function textoMotivoNoPublicado(
  motivo: MotivoNoPublicado | null | undefined,
): string {
  switch (motivo) {
    case "falta_en_nube":
      return "Falta sincronizar productos";
    case "inactivo":
      return "Tiene productos dados de baja";
    case "oculto":
      return "Tiene productos ocultos";
    case "sin_stock":
      return "Tiene productos sin stock";
    case "menos_de_2":
      return "Necesita 2+ productos disponibles";
    default:
      return "Visible en el catálogo";
  }
}

interface ProductoNube {
  id: string;
  activo: boolean;
  stock_actual: number;
  oculto: boolean | null;
  oculto_hasta: string | null;
}

function ocultoVigente(fila: ProductoNube, hoy: string): boolean {
  if (!fila.oculto) return false;
  const hasta = String(fila.oculto_hasta ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return true;
  return hasta > hoy;
}

/** 3.1: calcula si el combo se publica con el estado real de sus productos. */
export function calcularEstadoPublicacion(
  combo: Pick<ComboAdmin, "items" | "activo">,
  productos: ReadonlyMap<string, ProductoNube>,
  hoy: string = fechaHoyLocal(),
): EstadoPublicacion {
  let itemsEnNube = 0;
  let itemsDisponibles = 0;
  const motivos: MotivoNoPublicado[] = [];

  for (const item of combo.items) {
    const producto = productos.get(item.productoId);
    if (!producto) {
      motivos.push("falta_en_nube");
      continue;
    }
    itemsEnNube += 1;
    if (!producto.activo) {
      motivos.push("inactivo");
      continue;
    }
    if (ocultoVigente(producto, hoy)) {
      motivos.push("oculto");
      continue;
    }
    if (Math.trunc(Number(producto.stock_actual)) <= 0) {
      motivos.push("sin_stock");
      continue;
    }
    itemsDisponibles += 1;
  }

  const publicado = combo.activo && itemsDisponibles >= 2;
  const prioridad: MotivoNoPublicado[] = [
    "falta_en_nube",
    "inactivo",
    "oculto",
    "sin_stock",
  ];
  const motivo = publicado
    ? null
    : prioridad.find((clave) => motivos.includes(clave)) ??
      (itemsDisponibles < 2 ? "menos_de_2" : null);

  return { itemsEnNube, itemsDisponibles, publicado, motivo };
}

export interface EntradaCombo {
  id?: string | null;
  negocioId: string;
  nombre: string;
  descripcion?: string | null;
  imagenUrl?: string | null;
  etiqueta?: string | null;
  descuentoPct: number;
  activo: boolean;
  items: Array<{ productoId: string; cantidad: number }>;
}

export interface ResultadoCombo {
  ok: boolean;
  id?: string;
  error?: string;
}

function sanitizar(datos: EntradaCombo) {
  const nombre = String(datos.nombre ?? "").trim().slice(0, 120);
  const descripcion = String(datos.descripcion ?? "").trim().slice(0, 500) || null;
  const imagenUrl = String(datos.imagenUrl ?? "").trim().slice(0, 500) || null;
  const etiqueta = String(datos.etiqueta ?? "").trim().slice(0, 40) || null;
  const descuento = Math.min(50, Math.max(0, Number(datos.descuentoPct) || 0));

  const vistos = new Set<string>();
  const items: Array<{ productoId: string; cantidad: number }> = [];
  for (const item of datos.items ?? []) {
    const id = String(item.productoId ?? "").trim();
    if (!id || vistos.has(id)) continue;
    const cantidad = Math.min(99, Math.max(1, Math.trunc(Number(item.cantidad) || 1)));
    vistos.add(id);
    items.push({ productoId: id, cantidad });
  }

  return { nombre, descripcion, imagenUrl, etiqueta, descuento, items };
}

/** Lista los combos del negocio (staff), con sus ítems. */
export async function listarCombosNube(negocioId?: string | null): Promise<{
  ok: boolean;
  combos: ComboAdmin[];
  error?: string;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, combos: [], error: "Supabase no configurado." };

  const negocioFiltro = String(negocioId ?? "").trim();

  try {
    const consulta = cliente
      .from("combos")
      .select(
        "id, slug, nombre, descripcion, imagen_url, etiqueta, descuento_pct, activo, combo_items(producto_id, cantidad, orden)",
      );
    const { data, error } = negocioFiltro
      ? await consulta.eq("negocio_id", negocioFiltro).order("nombre", { ascending: true })
      : await consulta.order("nombre", { ascending: true });

    if (error) return { ok: false, combos: [], error: error.message };

    const combos: ComboAdmin[] = (Array.isArray(data) ? data : [])
      .map((fila): ComboAdmin | null => {
        const objeto = comoObjeto(fila);
        if (!objeto) return null;
        const id = texto(objeto.id);
        const nombre = texto(objeto.nombre);
        if (!id || !nombre) return null;
        const items = Array.isArray(objeto.combo_items)
          ? objeto.combo_items
              .map((item) => {
                const filaItem = comoObjeto(item);
                const productoId = filaItem ? texto(filaItem.producto_id) : null;
                if (!productoId) return null;
                return {
                  productoId,
                  cantidad: Math.min(
                    99,
                    Math.max(1, Math.trunc(numero(filaItem?.cantidad))),
                  ),
                  orden: Math.trunc(numero(filaItem?.orden)),
                };
              })
              .filter(
                (item): item is { productoId: string; cantidad: number; orden: number } =>
                  item !== null,
              )
          : [];

        return {
          id,
          slug: texto(objeto.slug),
          nombre,
          descripcion: texto(objeto.descripcion),
          imagenUrl: texto(objeto.imagen_url),
          etiqueta: texto(objeto.etiqueta),
          descuentoPct: Math.min(50, Math.max(0, numero(objeto.descuento_pct))),
          activo: objeto.activo !== false,
          items,
          estado: null,
        } satisfies ComboAdmin;
      })
      .filter((combo): combo is ComboAdmin => combo !== null);

    // 3.1: estado real de publicación en el catálogo (productos en la nube).
    const ids = [...new Set(combos.flatMap((combo) => combo.items.map((item) => item.productoId)))];
    if (ids.length === 0) {
      return { ok: true, combos };
    }

    const { data: filasProductos, error: errorProductos } = await cliente
      .from("productos")
      .select("id, activo, stock_actual, oculto, oculto_hasta")
      .in("id", ids);

    if (errorProductos) {
      return { ok: true, combos };
    }

    const mapa = new Map<string, ProductoNube>();
    for (const fila of Array.isArray(filasProductos) ? filasProductos : []) {
      const objeto = comoObjeto(fila);
      const id = objeto ? texto(objeto.id) : null;
      if (!id) continue;
      mapa.set(id, {
        id,
        activo: objeto?.activo !== false,
        stock_actual: numero(objeto?.stock_actual),
        oculto: Boolean(objeto?.oculto),
        oculto_hasta: texto(objeto?.oculto_hasta),
      });
    }

    return {
      ok: true,
      combos: combos.map((combo) => ({
        ...combo,
        estado: calcularEstadoPublicacion(combo, mapa),
      })),
    };
  } catch (fallo) {
    return {
      ok: false,
      combos: [],
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

/** Crea o actualiza un combo con sus ítems (reemplaza la lista). */
export async function guardarComboNube(datos: EntradaCombo): Promise<ResultadoCombo> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  const limpio = sanitizar(datos);
  if (!limpio.nombre) return { ok: false, error: "Poné el nombre del combo." };
  if (limpio.items.length < 2) {
    return { ok: false, error: "Un combo necesita al menos 2 productos." };
  }

  const sesion = await getSupabaseSession();
  const userId = sesion?.user?.id ?? null;

  const fila = {
    negocio_id: datos.negocioId,
    nombre: limpio.nombre,
    descripcion: limpio.descripcion,
    imagen_url: limpio.imagenUrl,
    etiqueta: limpio.etiqueta,
    descuento_pct: limpio.descuento,
    activo: datos.activo,
    actualizado_en: new Date().toISOString(),
  };

  try {
    let comboId = datos.id?.trim() || null;

    if (comboId) {
      // A7: en edición NO se toca `creado_por` (queda quien lo creó).
      const { data, error } = await cliente
        .from("combos")
        .update(fila)
        .eq("id", comboId)
        .select("id")
        .maybeSingle();
      if (error) return { ok: false, error: error.message };
      if (!data) return { ok: false, error: "No tenés permiso para editar este combo." };
    } else {
      const { data, error } = await cliente
        .from("combos")
        .insert({ ...fila, ...(userId ? { creado_por: userId } : {}) })
        .select("id")
        .maybeSingle();
      if (error) return { ok: false, error: error.message };
      comboId = texto(data?.id);
      if (!comboId) return { ok: false, error: "La base no devolvió el combo." };
    }

    const { error: errorBorrar } = await cliente
      .from("combo_items")
      .delete()
      .eq("combo_id", comboId);
    if (errorBorrar) return { ok: false, id: comboId, error: errorBorrar.message };

    const filas = limpio.items.map((item, indice) => ({
      combo_id: comboId,
      negocio_id: datos.negocioId,
      producto_id: item.productoId,
      cantidad: item.cantidad,
      orden: indice,
    }));

    const { error: errorItems } = await cliente.from("combo_items").insert(filas);
    if (errorItems) return { ok: false, id: comboId, error: errorItems.message };

    return { ok: true, id: comboId };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

/** 3.2: estado de cada producto base en la nube (para validar antes de guardar). */
export interface EstadoProductoNube {
  productoId: string;
  existe: boolean;
  activo: boolean;
  stock: number;
  oculto: boolean;
}

export async function verificarProductosNube(
  ids: readonly string[],
): Promise<Map<string, EstadoProductoNube>> {
  const unicos = [...new Set(ids.map((id) => String(id ?? "").trim()).filter(Boolean))];
  const mapa = new Map<string, EstadoProductoNube>();
  for (const id of unicos) {
    mapa.set(id, {
      productoId: id,
      existe: false,
      activo: false,
      stock: 0,
      oculto: false,
    });
  }

  const cliente = getSupabaseClient();
  if (!cliente || unicos.length === 0) return mapa;

  const hoy = fechaHoyLocal();
  try {
    const { data, error } = await cliente
      .from("productos")
      .select("id, activo, stock_actual, oculto, oculto_hasta")
      .in("id", unicos);
    if (error) return mapa;

    for (const fila of Array.isArray(data) ? data : []) {
      const objeto = comoObjeto(fila);
      const id = objeto ? texto(objeto.id) : null;
      if (!id) continue;
      const producto: ProductoNube = {
        id,
        activo: objeto?.activo !== false,
        stock_actual: numero(objeto?.stock_actual),
        oculto: Boolean(objeto?.oculto),
        oculto_hasta: texto(objeto?.oculto_hasta),
      };
      mapa.set(id, {
        productoId: id,
        existe: true,
        activo: producto.activo,
        stock: Math.trunc(producto.stock_actual),
        oculto: ocultoVigente(producto, hoy),
      });
    }

    return mapa;
  } catch {
    return mapa;
  }
}

/** 3.4: combos a los que pertenece un producto (para avisar en edición/baja). */
export async function combosConProducto(
  productoId: string,
): Promise<Array<{ id: string; nombre: string }>> {
  const cliente = getSupabaseClient();
  const id = String(productoId ?? "").trim();
  if (!cliente || !id) return [];

  try {
    const { data, error } = await cliente
      .from("combo_items")
      .select("combo_id, combos(id, nombre)")
      .eq("producto_id", id);
    if (error) return [];

    const combos: Array<{ id: string; nombre: string }> = [];
    const vistos = new Set<string>();
    for (const fila of Array.isArray(data) ? data : []) {
      const objeto = comoObjeto(fila);
      const combo = objeto ? comoObjeto(objeto.combos) : null;
      const comboId = combo ? texto(combo.id) : null;
      const nombre = combo ? texto(combo.nombre) : null;
      if (!comboId || vistos.has(comboId)) continue;
      vistos.add(comboId);
      combos.push({ id: comboId, nombre: nombre ?? "Combo" });
    }
    return combos;
  } catch {
    return [];
  }
}

/** Elimina un combo (los ítems caen por cascade). */
export async function eliminarComboNube(
  id: string,
  negocioId?: string | null,
): Promise<ResultadoCombo> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  const negocioFiltro = String(negocioId ?? "").trim();

  try {
    const consulta = cliente.from("combos").delete().eq("id", id);
    const { data, error } = negocioFiltro
      ? await consulta.eq("negocio_id", negocioFiltro).select("id")
      : await consulta.select("id");

    if (error) return { ok: false, error: error.message };
    // RLS puede devolver 204 sin error y 0 filas: eso NO es un borrado.
    if (!Array.isArray(data) || data.length === 0) {
      return {
        ok: false,
        error:
          "No se borró: no tenés permiso de dueña o el combo ya no existe.",
      };
    }
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
