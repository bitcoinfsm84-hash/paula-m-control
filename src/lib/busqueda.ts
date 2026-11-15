/**
 * Utilidades de búsqueda segura.
 *
 * Supabase/PostgREST parametriza los valores, pero los operadores `ilike`
 * usan `%` y `_` como comodines. Si un usuario los escribe, el patrón cambia.
 * Además, el constructor de filtros `.or()` usa comas y paréntesis como
 * separadores: hay que quitarlos del texto libre.
 */

const CARACTERES_PELIGROSOS = /[%_(),*'";\\]/g;

/** Texto libre apto para un `ilike`: sin comodines ni separadores de filtros. */
export function limpiarTextoBusqueda(
  texto: string | null | undefined,
  maximo = 80,
): string {
  return String(texto ?? "")
    .trim()
    .replace(CARACTERES_PELIGROSOS, "")
    .trim()
    .slice(0, Math.max(1, maximo));
}

/** Evita que un texto vacío después de limpiar genere un filtro inútil. */
export function hayTextoBusqueda(
  texto: string | null | undefined,
  maximo = 80,
): boolean {
  return limpiarTextoBusqueda(texto, maximo).length > 0;
}
