import {
  esSlugValido,
  normalizarSlug,
  normalizarEtiquetas,
  normalizarVariantes,
  type CatalogoPublico,
  type NegocioCatalogo,
  type ProductoCatalogo,
  type ProductoCatalogoDetalle,
} from "@/lib/catalogo";
import { getSupabasePublico } from "@/lib/supabase/publico";
import { normalizarTemaCatalogo } from "@/lib/temaCatalogo";

/**
 * Lectura del catálogo público contra las RPC de Supabase.
 *
 * Todo lo que entra desde la base se re-valida acá: la página nunca confía en
 * la forma del JSON. Si Supabase no está configurado, si la RPC falla o si el
 * negocio/producto no existe, se devuelve `null` y la página muestra un 404
 * elegante (nunca una pantalla en blanco ni un error crudo).
 */

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number {
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function comoObjeto(valor: unknown): Record<string, unknown> | null {
  if (Array.isArray(valor)) {
    return comoObjeto(valor[0]);
  }
  if (typeof valor === "object" && valor !== null) {
    return valor as Record<string, unknown>;
  }
  return null;
}

function parseNegocio(valor: unknown): NegocioCatalogo | null {
  const fila = comoObjeto(valor);
  if (!fila) return null;

  const id = texto(fila.id);
  const slug = texto(fila.slug);
  const nombre = texto(fila.nombre_negocio);
  if (!id || !slug || !nombre) return null;

  return {
    id,
    nombre_negocio: nombre,
    slug,
    telefono: texto(fila.telefono),
    logo_url: texto(fila.logo_url),
    tema_catalogo: normalizarTemaCatalogo(fila.tema_catalogo),
  instagram_url: texto(fila.instagram_url),
  };
}

function parseProducto(valor: unknown): ProductoCatalogo | null {
  const fila = comoObjeto(valor);
  if (!fila) return null;

  const id = texto(fila.id);
  const nombre = texto(fila.nombre);
  if (!id || !nombre) return null;

  return {
    id,
    slug: texto(fila.slug),
    nombre,
    categoria: texto(fila.categoria),
    descripcion: texto(fila.descripcion),
    codigo: texto(fila.codigo),
    variantes: normalizarVariantes(fila.variantes),
    etiquetas: normalizarEtiquetas(fila.etiquetas),
    precio_oferta:
      fila.precio_oferta === null || fila.precio_oferta === undefined
        ? null
        : numero(fila.precio_oferta),
    // Fase 41: `null` explícito = sólo contado (no se inventa un 0).
    precio_cuotas:
      fila.precio_cuotas === null || fila.precio_cuotas === undefined
        ? null
        : numero(fila.precio_cuotas),
    // Fase 42: cantidad de cuotas del plan. Sólo enteros positivos.
    cantidad_cuotas:
      typeof fila.cantidad_cuotas === "number" &&
      Number.isInteger(fila.cantidad_cuotas) &&
      fila.cantidad_cuotas > 0
        ? fila.cantidad_cuotas
        : null,
    guia_talles: texto(fila.guia_talles),
    precio_venta: numero(fila.precio_venta),
    stock_actual: Math.max(0, Math.trunc(numero(fila.stock_actual))),
    imagen_url: texto(fila.imagen_url),
  };
}

function parseProductos(valor: unknown): ProductoCatalogo[] {
  if (!Array.isArray(valor)) return [];
  return valor
    .map((fila) => parseProducto(fila))
    .filter((producto): producto is ProductoCatalogo => producto !== null);
}

/**
 * Catálogo completo de un negocio (negocio + productos visibles).
 * `null` = slug inexistente / RPC no disponible / error.
 */
export async function obtenerCatalogoPublico(
  slug: string,
): Promise<CatalogoPublico | null> {
  const normalizado = normalizarSlug(slug);
  if (!esSlugValido(normalizado)) return null;

  const cliente = getSupabasePublico();
  if (!cliente) {
    console.warn("[catálogo] Supabase público no configurado");
    return null;
  }

  try {
    const { data, error } = await cliente.rpc("catalogo_publico", {
      p_slug: normalizado,
    });

    if (error) {
      console.warn("[catálogo] catalogo_publico:", error.message);
      return null;
    }

    const cuerpo = comoObjeto(data);
    if (!cuerpo) return null;

    const negocio = parseNegocio(cuerpo.negocio);
    if (!negocio) return null;

    return { negocio, productos: parseProductos(cuerpo.productos) };
  } catch (error) {
    console.warn(
      "[catálogo] no se pudo leer el catálogo:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/**
 * Ficha pública de un producto (con su negocio).
 * `null` = slug/producto inexistente, producto agotado, de otro negocio o error.
 */
export async function obtenerProductoPublico(
  slug: string,
  productoSlug: string,
): Promise<ProductoCatalogoDetalle | null> {
  const normalizado = normalizarSlug(slug);
  const segmento = (productoSlug ?? "").trim();
  if (!esSlugValido(normalizado)) return null;
  if (!segmento) return null;

  const cliente = getSupabasePublico();
  if (!cliente) {
    console.warn("[catálogo] Supabase público no configurado");
    return null;
  }

  try {
    // Compatibilidad: una URL vieja con UUID se resuelve por id y la página
    // redirige a la URL con slug. Las URLs nuevas van por la RPC de slug.
    const porId = UUID.test(segmento);
    const { data, error } = porId
      ? await cliente.rpc("catalogo_producto_publico", {
          p_slug: normalizado,
          p_producto_id: segmento,
        })
      : await cliente.rpc("catalogo_producto_publico_por_slug", {
          p_slug: normalizado,
          p_producto_slug: segmento,
        });

    if (error) {
      console.warn("[catálogo] catalogo_producto_publico:", error.message);
      return null;
    }

    const cuerpo = comoObjeto(data);
    if (!cuerpo) return null;

    const negocio = parseNegocio(cuerpo.negocio);
    const producto = parseProducto(cuerpo.producto);
    if (!negocio || !producto) return null;

    return { negocio, producto };
  } catch (error) {
    console.warn(
      "[catálogo] no se pudo leer el producto:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}
