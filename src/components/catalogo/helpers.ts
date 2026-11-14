import type { ProductoCatalogo } from "@/lib/catalogo";

/**
 * Helpers puros del catálogo público que no viven en `lib/catalogo.ts`.
 *
 * Acá se concentran las decisiones de presentación que conviene testear sin
 * React: qué imagen se puede mostrar, cuál sirve para compartir (Open Graph) y
 * cómo se nombra la cantidad de productos.
 *
 * Ojo: no importa valores de `@/lib/catalogo` para que `node --test` lo pueda
 * levantar sin depender del alias; solo usa tipos (se borran al ejecutar).
 */

/**
 * URL de imagen segura para un `<img>`:
 * - `https://` / `http://` (Storage de Supabase, CDN, etc.)
 * - `data:image/...` (fotos de perfil viejas guardadas como data URL)
 * - rutas internas que empiezan con una sola barra (`/imagenes/x.jpg`)
 *
 * Rechaza cualquier otro esquema, las barras dobles y los valores vacíos.
 */
export function urlImagenVisible(
  valor: string | null | undefined,
): string | null {
  const url = (valor ?? "").trim();
  if (!url) return null;
  if (/^data:image\//i.test(url)) return url;
  if (/^https?:\/\//i.test(url)) return url;
  if (/^\/(?!\/)/.test(url)) return url;
  return null;
}

/**
 * URL utilizable como `og:image`. Las redes sociales necesitan una URL
 * absoluta: las data URL y las rutas internas se descartan.
 */
export function imagenCompartible(
  valor: string | null | undefined,
): string | null {
  const url = urlImagenVisible(valor);
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

/** Primera imagen compartible entre las candidatas (logo, fotos, …). */
export function imagenParaCompartir(
  candidatas: Array<string | null | undefined>,
): string | null {
  for (const candidata of candidatas) {
    const url = imagenCompartible(candidata);
    if (url) return url;
  }
  return null;
}

/** "1 producto" / "N productos" / estado vacío, para encabezados y metadata. */
export function textoProductos(cantidad: number): string {
  const total = Number.isFinite(cantidad)
    ? Math.max(0, Math.trunc(cantidad))
    : 0;
  if (total === 0) return "Todavía no hay productos";
  if (total === 1) return "1 producto";
  return `${total} productos`;
}

/** Descripción corta del catálogo para `generateMetadata`. */
export function descripcionCatalogo(
  nombreNegocio: string | null | undefined,
  cantidadProductos: number,
  consultarPorWhatsapp = true,
): string {
  const nombre = (nombreNegocio ?? "").trim() || "este negocio";
  const total = Number.isFinite(cantidadProductos)
    ? Math.max(0, Math.trunc(cantidadProductos))
    : 0;

  if (total === 0) {
    return `El catálogo de ${nombre} todavía no tiene productos publicados.`;
  }

  const productos = `${total} ${total === 1 ? "producto" : "productos"}`;
  const cierre = consultarPorWhatsapp
    ? "Consultanos por WhatsApp."
    : "Consultanos por disponibilidad y precios.";

  return `Catálogo de ${nombre}: ${productos}. ${cierre}`;
}

/** Texto del eyebrow de categoría: la categoría cargada o "Catálogo". */
export function categoriaVisible(
  producto: Pick<ProductoCatalogo, "categoria">,
): string {
  return producto.categoria?.trim() || "Catálogo";
}
