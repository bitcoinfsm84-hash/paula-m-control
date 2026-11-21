import { getSupabaseClient, getSupabaseSession } from "@/lib/supabase/client";
import { getSupabasePublico } from "@/lib/supabase/publico";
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
export async function listarCombosNube(): Promise<{
  ok: boolean;
  combos: ComboAdmin[];
  error?: string;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, combos: [], error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente
      .from("combos")
      .select(
        "id, slug, nombre, descripcion, imagen_url, etiqueta, descuento_pct, activo, combo_items(producto_id, cantidad, orden)",
      )
      .order("nombre", { ascending: true });

    if (error) return { ok: false, combos: [], error: error.message };

    const combos: ComboAdmin[] = (Array.isArray(data) ? data : [])
      .map((fila) => {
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
        } satisfies ComboAdmin;
      })
      .filter((combo): combo is ComboAdmin => combo !== null);

    return { ok: true, combos };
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

/** Elimina un combo (los ítems caen por cascade). */
export async function eliminarComboNube(id: string): Promise<ResultadoCombo> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { error } = await cliente.from("combos").delete().eq("id", id);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
