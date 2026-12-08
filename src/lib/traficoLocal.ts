/**
 * Dedupe local del tráfico (Fase 83).
 *
 * Para no inflar escrituras (y Disk IO) en Supabase:
 * - una visita por sesión de navegador,
 * - una vista por producto por sesión.
 * Los clics de WhatsApp/compartir no se deduplican: cada clic es intención real.
 *
 * Se usa `sessionStorage` (no cookies): al cerrar la pestaña la ventana vuelve
 * a contar. Si el almacenamiento está bloqueado, se registra igual (mejor
 * contar de más que perder la señal), pero nunca se rompe la pantalla.
 *
 * Módulo puro salvo `almacenSesion()`; `permiteRegistrar`/`marcarRegistrado`
 * reciben el almacén para poder testearse con `node --test`.
 */

export const DEDUPE_TTL_MS = 6 * 60 * 60 * 1000;

const PREFIJO = "pm:trafico:";

export interface AlmacenDedupe {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
}

export function claveVisita(slug: string): string {
  return `${PREFIJO}visita:${slug}`;
}

export function claveVista(productoId: string): string {
  return `${PREFIJO}vista:${productoId}`;
}

export function claveTiempo(slug: string): string {
  return `${PREFIJO}tiempo:${slug}`;
}

/** Acumulador de milisegundos visibles entre montajes de la misma sesión. */
export function claveTiempoAcumulado(slug: string): string {
  return `${PREFIJO}tiempo-acumulado:${slug}`;
}

/** ¿Todavía no se registró esa clave dentro de la ventana? */
export function permiteRegistrar(
  almacen: AlmacenDedupe | null,
  clave: string,
  ahora = Date.now(),
  ttlMs = DEDUPE_TTL_MS,
): boolean {
  if (!almacen) return true;
  try {
    const previo = Number(almacen.getItem(clave) ?? 0);
    if (!Number.isFinite(previo) || previo <= 0) return true;
    return ahora - previo >= ttlMs;
  } catch {
    return true;
  }
}

/** Anota la clave como registrada ahora. Silencioso si el storage falla. */
export function marcarRegistrado(
  almacen: AlmacenDedupe | null,
  clave: string,
  ahora = Date.now(),
): void {
  if (!almacen) return;
  try {
    almacen.setItem(clave, String(ahora));
  } catch {
    /* modo privado o storage lleno */
  }
}

/** `sessionStorage` del navegador, o `null` fuera del cliente. */
export function almacenSesion(): AlmacenDedupe | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
