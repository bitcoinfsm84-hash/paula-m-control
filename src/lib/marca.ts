/**
 * Identidad de marca de la aplicación (GADU Control).
 *
 * Fuente única del nombre visible y de las rutas de los logos. Las rutas se
 * guardan ya codificadas (`%20`) porque los archivos originales tienen espacios
 * y así funcionan igual en `<img>`, en el manifest y en CSS.
 *
 * Los assets son dos variantes del mismo lockup:
 *  - día:   `logo azul gadu para fondo blanco.png`
 *  - noche: `logo blanco gadu para fondo oscuro.png`
 */

export const MARCA = {
  /** Nombre comercial visible. */
  nombre: "GADU Control",
  /** Nombre corto (manifest, badges). */
  nombreCorto: "GADU",
  /** Bajada comercial. */
  descripcion:
    "Catálogo, landing page y control de ventas para tu comercio.",
  /** Dominio público de producción (se puede pisar con NEXT_PUBLIC_SITE_URL). */
  siteUrl:
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
    "https://gaducontrol.vercel.app",
  /**
   * URL pública del ecosistema GADU Turnos.
   * Sin variable configurada queda null: no se inventa un dominio.
   */
  turnosUrl: (() => {
    const valor = process.env.NEXT_PUBLIC_GADU_TURNOS_URL?.trim();
    if (!valor || !/^https:\/\//i.test(valor)) return null;
    return valor.replace(/\/+$/, "");
  })(),
  /** Logo para fondo claro (modo día). */
  logoDia: "/logo%20azul%20gadu%20para%20fondo%20blanco.png",
  /** Logo para fondo oscuro (modo noche). */
  logoNoche: "/logo%20blanco%20gadu%20para%20fondo%20oscuro.png",
} as const;

/** URL absoluta de una ruta interna sobre el dominio público. */
export function urlPublica(ruta: string): string {
  const limpia = ruta.startsWith("/") ? ruta : `/${ruta}`;
  return `${MARCA.siteUrl}${limpia}`;
}

/**
 * URL pública de la landing del comercio: `https://gaducontrol.vercel.app/<slug>`.
 * El slug se normaliza igual que en el catálogo (minúsculas, sin barras).
 */
export function urlLandingComercio(slug: string | null | undefined): string | null {
  const limpio = String(slug ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "");
  if (!limpio) return null;
  return urlPublica(`/${encodeURIComponent(limpio)}`);
}
