/**
 * Reglas puras de limpieza local (M2).
 *
 * No importa Dexie ni React: se testea con `node --test`.
 */

export type EstadoColaLocal = "pending" | "syncing" | "failed" | "synced";

export interface ItemColaLocal {
  status: EstadoColaLocal | string;
}

/**
 * Cuenta los cambios que todavía no están confirmados en la nube.
 * Cualquier estado distinto de `synced` bloquea el borrado local.
 */
export function contarPendientesDeCola(
  items: readonly ItemColaLocal[],
): number {
  return items.filter((item) => item.status !== "synced").length;
}

export function puedeBorrarLocal(pendientes: number): boolean {
  return Number.isFinite(pendientes) && pendientes === 0;
}
