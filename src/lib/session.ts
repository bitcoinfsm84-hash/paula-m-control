/**
 * Identidad activa del dispositivo.
 *
 * La app es local-first y multiusuario: cada cuenta tiene su PROPIA base
 * IndexedDB (`CrediControlDB_<uid>`), así los datos de dos personas nunca se
 * mezclan aunque compartan el mismo teléfono o navegador.
 *
 * Sin sesión se usa la base histórica `CrediControlDB` (modo invitado/local).
 * Al iniciar sesión se guarda el uid y se recarga la app para abrir la base
 * correcta. Este módulo no importa Dexie para poder usarse en cualquier capa.
 */

export const GUEST_USER_ID = "local-user";
export const GUEST_DB_NAME = "CrediControlDB";

const ACTIVE_USER_KEY = "pm.usuario.activo";
const GUEST_CLAIMED_KEY = "pm.guest.claimed.by";

/** Exportada para escuchar cambios entre pestañas. */
export const ACTIVE_USER_STORAGE_KEY = ACTIVE_USER_KEY;

/**
 * Aviso pendiente de "importamos los datos del modo invitado a tu cuenta".
 * Se escribe antes de recargar y `MigrationNotice` lo muestra una sola vez.
 */
export const MIGRACION_PENDIENTE_KEY = "pm.migracion.pendiente";

/** uid activo (o el invitado si no hay sesión). */
export function getActiveUserId(): string {
  if (typeof window === "undefined") return GUEST_USER_ID;
  try {
    return window.localStorage.getItem(ACTIVE_USER_KEY) || GUEST_USER_ID;
  } catch {
    return GUEST_USER_ID;
  }
}

/** ¿Hay una cuenta real activa en este dispositivo? */
export function hayUsuarioActivo(): boolean {
  return getActiveUserId() !== GUEST_USER_ID;
}

export function setActiveUserId(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACTIVE_USER_KEY, userId);
  } catch {
    /* almacenamiento bloqueado */
  }
}

export function clearActiveUser(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ACTIVE_USER_KEY);
  } catch {
    /* almacenamiento bloqueado */
  }
}

/** Nombre de la base IndexedDB para un usuario (invitado = base histórica). */
export function getDbNameForUser(userId: string = getActiveUserId()): string {
  if (!userId || userId === GUEST_USER_ID) return GUEST_DB_NAME;
  return `${GUEST_DB_NAME}_${userId}`;
}

/**
 * Marca qué cuenta reclamó los datos del modo invitado. Evita que una segunda
 * persona que use el mismo dispositivo se lleve los datos de la primera.
 */
export function getGuestClaimedBy(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(GUEST_CLAIMED_KEY);
  } catch {
    return null;
  }
}

export function markGuestClaimed(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GUEST_CLAIMED_KEY, userId);
  } catch {
    /* almacenamiento bloqueado */
  }
}
