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
  baseUrl?: string,
): string | null {
  const url = urlImagenVisible(valor);
  if (!url) return null;
  if (/^https:\/\//i.test(url)) return url;
  // Open Graph/WhatsApp no acepta imágenes inseguras. En desarrollo HTTP se
  // usa el fallback absoluto; producción siempre debe servir por HTTPS.
  if (/^http:\/\//i.test(url)) return null;
  if (baseUrl && /^\/(?!\/)/.test(url)) {
    try {
      return new URL(url, baseUrl).toString();
    } catch {
      return null;
    }
  }
  return null;
}

/** Primera imagen compartible entre las candidatas (logo, fotos, …). */
export function imagenParaCompartir(
  candidatas: Array<string | null | undefined>,
  baseUrl?: string,
): string | null {
  for (const candidata of candidatas) {
    const url = imagenCompartible(candidata, baseUrl);
    if (url) return url;
  }
  return null;
}

const HOSTS_IMAGEN_EXTERNA = [
  "images.unsplash.com",
] as const;

function hostImagenExterna(valor: string | null | undefined): string | null {
  const url = urlImagenVisible(valor);
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    const permitido = HOSTS_IMAGEN_EXTERNA.some(
      (base) => host === base || host.endsWith(`.${base}`),
    );
    return permitido ? host : null;
  } catch {
    return null;
  }
}

/**
 * ¿La imagen externa se puede intentar optimizar con `next/image`?
 *
 * Sólo los dominios de las fotos de prueba están declarados en
 * `images.remotePatterns`. El catálogo intenta primero la versión optimizada
 * (Vercel la descarga y sirve same-origin) y, si falla, cae a un `<img>` nativo.
 */
export function esImagenExternaOptimizable(
  valor: string | null | undefined,
): boolean {
  return hostImagenExterna(valor) !== null;
}

/**
 * URL del proxy same-origin para las fotos de prueba.
 *
 * Último recurso si el navegador no puede llegar al CDN (red corporativa,
 * bloqueo de hotlink, etc.). El route handler sólo acepta estos mismos hosts.
 */
export function urlProxyImagen(
  valor: string | null | undefined,
): string | null {
  if (!hostImagenExterna(valor)) return null;
  const url = urlImagenVisible(valor);
  if (!url) return null;
  return `/api/imagen-remota?url=${encodeURIComponent(url)}`;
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
