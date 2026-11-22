/**
 * Rutas y redirecciones de autenticación.
 *
 * La app exige una cuenta de Google para abrirse. Este módulo concentra las
 * reglas para que el middleware (servidor), el AuthGate (cliente) y el login
 * decidan exactamente lo mismo.
 *
 * Sin dependencias de Next/React: se puede testear con `node --test`.
 */

/** Rutas que se pueden abrir sin sesión (login, legales, assets de la PWA). */
export const RUTAS_PUBLICAS: readonly string[] = [
  "/login",
  "/registro",
  "/terminos",
  "/aviso-legal",
  "/privacidad",
  "/cookies",
  "/offline.html",
  "/manifest.json",
  "/sw.js",
  "/favicon.ico",
  "/robots.txt",
  // Catálogo público: lo abre una clienta desde un link de WhatsApp, sin cuenta.
  "/catalogo",
  // Invitación por link: la persona que la recibe puede no tener sesión todavía.
  "/invitacion",
  // Landing comercial y demo pública (Fase 12).
  "/inicio",
  "/demo",
];

/** Prefijos públicos (el callback de OAuth, los iconos, el catálogo y las invitaciones). */
const PREFIJOS_PUBLICOS: readonly string[] = [
  "/auth/",
  "/icons/",
  "/catalogo/",
  "/invitacion/",
];

/** Normaliza una ruta de navegación: sin query/hash, con barra inicial. */
export function normalizarRuta(pathname: string): string {
  const cruda = (pathname ?? "").split("#")[0].split("?")[0].trim();
  if (!cruda) return "/";
  const conBarra = cruda.startsWith("/") ? cruda : `/${cruda}`;
  if (conBarra.length > 1 && conBarra.endsWith("/")) {
    return conBarra.replace(/\/+$/, "") || "/";
  }
  return conBarra;
}

/**
 * ¿La ruta se puede ver sin iniciar sesión?
 *
 * Los archivos estáticos (imágenes, fuentes, JS, CSS) también son públicos:
 * el middleware ya los excluye, pero el shell y los tests comparten la regla.
 */
export function esRutaPublica(pathname: string): boolean {
  const ruta = normalizarRuta(pathname);

  if (RUTAS_PUBLICAS.includes(ruta)) return true;
  if (PREFIJOS_PUBLICOS.some((prefijo) => ruta.startsWith(prefijo))) return true;

  // Assets: /img/logo.png, /fuentes/x.woff2, etc.
  if (/\.[a-z0-9]{2,8}$/i.test(ruta)) return true;

  return false;
}

/**
 * Valida el parámetro `next` de login/callback.
 *
 * Solo acepta rutas internas. Evita redirecciones abiertas a otro dominio
 * (`https://...`, `//evil.com`) y valores raros con saltos de línea.
 */
export function rutaSegura(
  valor: string | null | undefined,
  respaldo = "/",
): string {
  const ruta = (valor ?? "").trim();
  if (!ruta) return respaldo;
  if (ruta.length > 2000) return respaldo;
  if (ruta.includes("://")) return respaldo;
  if (!ruta.startsWith("/")) return respaldo;
  if (ruta.startsWith("//")) return respaldo;
  if (ruta.includes("\\") || /[\r\n\t]/.test(ruta)) return respaldo;
  return ruta;
}

/** URL de login conservando el destino al que la persona quería entrar. */
export function rutaDeIngreso(pathname: string, search = ""): string {
  const destino = `${normalizarRuta(pathname)}${search ?? ""}`;
  return `/login?next=${encodeURIComponent(destino)}`;
}

/**
 * Destino de la raíz pública (Fase 12).
 *
 * `/` es el dashboard para quien tiene sesión, pero sin sesión mostramos la
 * landing comercial. Devuelve `/inicio` solo en ese caso; el middleware decide
 * el `NextResponse.redirect`. Es puro para poder testearlo sin NextRequest.
 */
export function destinoRaizPublica(
  pathname: string,
  tieneSesion: boolean,
): string | null {
  return normalizarRuta(pathname) === "/" && !tieneSesion ? "/inicio" : null;
}
