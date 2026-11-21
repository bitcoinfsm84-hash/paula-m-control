/**
 * Galería de fotos por producto (hasta 10).
 *
 * - `imagen_url` sigue siendo la foto principal y se mantiene en la primera
 *   posición de la galería.
 * - Compatible con productos viejos: si no hay `imagenes`, se usa `imagen_url`.
 * - Las URLs válidas son http(s), data:image/ y rutas internas `/…`.
 */

export const MAX_FOTOS_PRODUCTO = 10;

const URL_FOTO = /^(https?:\/\/|data:image\/|\/(?!\/))/i;

function normalizarUrl(valor: unknown): string | null {
  const url = String(valor ?? "").trim();
  if (!url || url.length > 500_000) return null;
  return URL_FOTO.test(url) ? url : null;
}

/** Normaliza la galería y deja la foto principal primero (máx. 10). */
export function normalizarGaleria(
  imagenes: unknown,
  imagenUrl?: unknown,
): string[] {
  const lista: string[] = [];

  if (Array.isArray(imagenes)) {
    for (const valor of imagenes) {
      const url = normalizarUrl(valor);
      if (!url || lista.includes(url)) continue;
      lista.push(url);
      if (lista.length >= MAX_FOTOS_PRODUCTO) break;
    }
  }

  const principal = normalizarUrl(imagenUrl);
  if (principal) {
    const indice = lista.indexOf(principal);
    if (indice >= 0) lista.splice(indice, 1);
    lista.unshift(principal);
  }

  return lista.slice(0, MAX_FOTOS_PRODUCTO);
}

/** Agrega una foto al final si es válida, no está repetida y hay lugar. */
export function agregarFoto(galeria: readonly string[], url: unknown): string[] {
  const nueva = normalizarUrl(url);
  if (!nueva || galeria.includes(nueva) || galeria.length >= MAX_FOTOS_PRODUCTO) {
    return [...galeria];
  }
  return [...galeria, nueva];
}

/** Quita una foto por índice (sin tocar las demás). */
export function quitarFoto(
  galeria: readonly string[],
  indice: number,
): string[] {
  if (indice < 0 || indice >= galeria.length) return [...galeria];
  return galeria.filter((_, posicion) => posicion !== indice);
}

/** Mueve una foto una posición (−1 izquierda, +1 derecha). */
export function moverFoto(
  galeria: readonly string[],
  indice: number,
  direccion: -1 | 1,
): string[] {
  const destino = indice + direccion;
  if (
    indice < 0 ||
    indice >= galeria.length ||
    destino < 0 ||
    destino >= galeria.length
  ) {
    return [...galeria];
  }
  const copia = [...galeria];
  const [foto] = copia.splice(indice, 1);
  copia.splice(destino, 0, foto);
  return copia;
}

/** Marca una foto como principal (la mueve al primer lugar). */
export function hacerPrincipal(
  galeria: readonly string[],
  indice: number,
): string[] {
  if (indice <= 0 || indice >= galeria.length) return [...galeria];
  const copia = [...galeria];
  const [foto] = copia.splice(indice, 1);
  copia.unshift(foto);
  return copia;
}

/** ¿La galería tiene al menos una foto? */
export function galeriaTieneFotos(galeria: readonly string[] | null | undefined): boolean {
  return Array.isArray(galeria) && galeria.some((url) => normalizarUrl(url) !== null);
}
