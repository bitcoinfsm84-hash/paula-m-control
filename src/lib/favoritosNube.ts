import { getSupabaseClient } from "@/lib/supabase/client";
import { getSupabasePublico } from "@/lib/supabase/publico";
import { guardarCacheRpc, leerCacheRpc } from "@/lib/cacheRpcPublica";
import { parseProducto } from "@/lib/catalogoNube";
import {
  parseRankingFavoritos,
  type FilaRankingFavoritos,
} from "@/lib/favoritosRanking";
import type { ProductoCatalogo } from "@/lib/catalogo";

export type { FilaRankingFavoritos } from "@/lib/favoritosRanking";

/**
 * Favoritos del público (Fase 60).
 *
 * - El corazón se sigue guardando en `localStorage`; al **agregar** se avisa
 *   una sola vez por producto/dispositivo a la RPC (contador agregado anónimo).
 * - La tira pública usa `catalogo_favoritos_top`.
 * - El ranking de /admin usa `favoritos_ranking` (sólo dueña).
 *
 * No se guarda ningún dato del visitante (ni IP, ni cookies, ni user id).
 */

const CLAVE_CONTADO = "pm:catalogo:favorito-contado:";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function yaContado(productoId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return Boolean(window.localStorage.getItem(`${CLAVE_CONTADO}${productoId}`));
  } catch {
    return false;
  }
}

function marcarContado(productoId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${CLAVE_CONTADO}${productoId}`, "1");
  } catch {
    /* storage bloqueado */
  }
}

/** ¿Este dispositivo ya sumó un guardado para este producto? */
export function favoritoYaContadoEnEsteDispositivo(
  productoId: string | null | undefined,
): boolean {
  const id = String(productoId ?? "").trim();
  return id ? yaContado(id) : true;
}

/** Suma 1 al contador público (una vez por producto y dispositivo). */
export async function registrarFavoritoPublico(
  slug: string | null | undefined,
  productoId: string | null | undefined,
): Promise<number | null> {
  const negocioSlug = String(slug ?? "").trim();
  const id = String(productoId ?? "").trim();
  if (!negocioSlug || !UUID.test(id)) return null;
  if (yaContado(id)) return null;

  const cliente = getSupabasePublico();
  if (!cliente) return null;

  try {
    const { data, error } = await cliente.rpc("registrar_favorito_publico", {
      p_slug: negocioSlug,
      p_producto_id: id,
    });
    if (error) return null;
    marcarContado(id);
    const total = Number((data as { total?: unknown } | null)?.total);
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Tira pública                                                               */
/* -------------------------------------------------------------------------- */

export interface ProductoFavorito {
  producto: ProductoCatalogo;
  favoritos: number;
}

export type EstadoFavoritosTop =
  | { estado: "ok"; productos: ProductoFavorito[] }
  | { estado: "no_sql" }
  | { estado: "error"; error: string };

/** Interpreta la respuesta de `catalogo_favoritos_top` (función pura). */
export function parseFavoritosTop(respuesta: unknown): ProductoFavorito[] {
  const fila = comoObjeto(Array.isArray(respuesta) ? respuesta[0] : respuesta);
  if (!fila) return [];
  const crudos = Array.isArray(fila.productos) ? fila.productos : [];

  const productos: ProductoFavorito[] = [];
  for (const crudo of crudos) {
    const producto = parseProducto(crudo);
    if (!producto) continue;
    const favoritos = Math.max(0, Math.trunc(numero(comoObjeto(crudo)?.favoritos)));
    productos.push({ producto, favoritos });
  }
  return productos;
}

/** Top de guardados (público): sólo productos con stock, activos y visibles. */
export async function consultarFavoritosTop(
  slug: string,
  limite = 8,
  umbral = 3,
): Promise<EstadoFavoritosTop> {
  const clave = `favoritos:${slug}:${limite}:${umbral}`;
  const cache = leerCacheRpc<EstadoFavoritosTop>(clave);
  if (cache) return cache;
  const estado = await consultarFavoritosTopSinCache(slug, limite, umbral);
  if (estado.estado !== "error") guardarCacheRpc(clave, estado);
  return estado;
}

async function consultarFavoritosTopSinCache(
  slug: string,
  limite: number,
  umbral: number,
): Promise<EstadoFavoritosTop> {
  const cliente = getSupabasePublico();
  if (!cliente) return { estado: "no_sql" };

  try {
    const { data, error } = await cliente.rpc("catalogo_favoritos_top", {
      p_slug: slug,
      p_limite: limite,
      p_umbral: umbral,
    });

    if (error) {
      return esFuncionInexistente(error)
        ? { estado: "no_sql" }
        : { estado: "error", error: error.message };
    }

    return { estado: "ok", productos: parseFavoritosTop(data) };
  } catch (fallo) {
    return {
      estado: "error",
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Ranking de /admin                                                          */
/* -------------------------------------------------------------------------- */

export async function consultarFavoritosRanking(): Promise<{
  ok: boolean;
  items: FilaRankingFavoritos[];
  error?: string;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, items: [], error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("favoritos_ranking", { p_limite: 20 });
    if (error) return { ok: false, items: [], error: error.message };

    const fila = comoObjeto(Array.isArray(data) ? data[0] : data);
    if (!fila || fila.ok !== true) {
      return {
        ok: false,
        items: [],
        error: "Sólo la dueña puede ver el ranking de favoritos.",
      };
    }

    return { ok: true, items: parseRankingFavoritos(data) };
  } catch (fallo) {
    return {
      ok: false,
      items: [],
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
