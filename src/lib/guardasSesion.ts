import { almacenDispositivo, type Almacen } from "./almacenDispositivo.ts";

/**
 * Guardas por sesión para no repetir altas best-effort (F2).
 *
 * `asegurarUsuarioNube` hace SELECT + (si no hay fila) INSERT en `usuarios`.
 * Cuando RLS devuelve vacío, el INSERT falla y se reintentaba en cada pestaña
 * o recarga: un POST por apertura que casi siempre termina en error.
 *
 * Acá se recuerda en el dispositivo que ya se intentó para esa cuenta, con un
 * TTL largo. Así, en el peor caso, es un intento cada 6 horas y no por carga.
 */

const PREFIJO = "pm.usuario.asegurado.";
const TTL_MS = 6 * 60 * 60 * 1000;

function claveDe(uid: string): string {
  return `${PREFIJO}${uid}`;
}

/** ¿Ya se intentó asegurar esta cuenta dentro de la ventana? */
export function yaAsegurado(
  uid: string,
  ahora: number = Date.now(),
  almacen: Almacen | null = almacenDispositivo(),
  ttlMs: number = TTL_MS,
): boolean {
  if (!almacen) return false;
  try {
    const crudo = almacen.getItem(claveDe(uid));
    if (!crudo) return false;
    const cuando = Number(crudo);
    if (!Number.isFinite(cuando)) return false;
    return ahora - cuando < ttlMs;
  } catch {
    return false;
  }
}

/** Marca el intento (se llama antes de disparar el POST). */
export function marcarAsegurado(
  uid: string,
  ahora: number = Date.now(),
  almacen: Almacen | null = almacenDispositivo(),
): void {
  if (!almacen) return;
  try {
    almacen.setItem(claveDe(uid), String(ahora));
  } catch {
    /* sin almacenamiento: se reintentará la próxima */
  }
}

/** Olvida la marca (logout de esa cuenta o tests). */
export function olvidarAsegurado(
  uid: string,
  almacen: Almacen | null = almacenDispositivo(),
): void {
  if (!almacen) return;
  try {
    almacen.removeItem(claveDe(uid));
  } catch {
    /* sin almacenamiento */
  }
}

export const TTL_ASEGURADO_MS = TTL_MS;
