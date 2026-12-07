import { limpiarAccesoActual } from "@/lib/accesoActual";
import { limpiarAccesoCache } from "@/lib/accesoNube";
import { limpiarSesionBoveda } from "@/lib/bovedaSesion";
import {
  clearActiveUser,
  getActiveUserId,
  getGuestClaimedBy,
  GUEST_USER_ID,
  markGuestClaimed,
  setActiveUserId,
} from "@/lib/session";
import { migrarDatosInvitadoAUsuario } from "@/lib/migracionLocal";

/**
 * Prepara el dispositivo para la cuenta que acaba de iniciar sesión.
 *
 * Si venía del modo invitado y esa base no fue reclamada, importa los datos a
 * la base exclusiva del usuario y recién después cambia la cuenta activa. El
 * llamador debe recargar la app para abrir la base IndexedDB correcta.
 */
export async function finalizarIngreso(
  userId: string,
): Promise<{ migrados: number }> {
  const anterior = getActiveUserId();
  let migrados = 0;

  if (anterior === GUEST_USER_ID && !getGuestClaimedBy()) {
    migrados = await migrarDatosInvitadoAUsuario(userId);
    markGuestClaimed(userId);
  }

  setActiveUserId(userId);
  return { migrados };
}

/**
 * Salida local (sesión ya cerrada o a punto de cerrarse).
 *
 * - Borra el acceso en memoria y el cache offline del rol/negocio.
 * - Limpia la cuenta activa y las marcas de sincronización.
 * - Recarga completa en `/login` (el middleware y la PWA no reutilizan el
 *   documento anterior).
 *
 * Los botones "Cerrar sesión" usan `cerrarSesionCompleta()` (que llama al
 * servidor y después a esta función). `SessionGuard` la llama cuando Supabase
 * ya avisó `SIGNED_OUT`.
 */
export function finalizarSalida(): void {
  if (typeof window === "undefined") return;

  limpiarAccesoActual();
  limpiarSesionBoveda();
  // El cache vive en IndexedDB; si falla, la recarga igual limpia la memoria.
  void limpiarAccesoCache().catch(() => undefined);

  clearActiveUser();

  try {
    const clavesSync: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const clave = window.sessionStorage.key(i);
      if (clave?.startsWith("pm.sync.")) clavesSync.push(clave);
    }
    clavesSync.forEach((clave) => window.sessionStorage.removeItem(clave));
  } catch {
    /* sessionStorage bloqueado */
  }

  // Recarga completa: `href` (no router) para que no quede ninguna capa de la
  // PWA sirviendo la app con la sesión vieja.
  window.location.href = "/login?salida=1";
}

/* -------------------------------------------------------------------------- */
/* Navegación de una sola vez                                                 */
/* -------------------------------------------------------------------------- */

/*
 * Varias capas (AuthGate, SessionGuard, login) pueden querer redirigir o
 * recargar durante el arranque. Sin este candado, cada una dispara su propio
 * `location.replace` y se producen navegaciones en cadena. El flag vive en el
 * documento actual; una navegación real lo reinicia.
 */

let redirigiendo = false;

/** Redirige sólo la primera vez en este documento. Devuelve si navegó. */
export function redirigirUnaVez(destino: string): boolean {
  if (typeof window === "undefined" || redirigiendo) return false;
  redirigiendo = true;
  try {
    window.location.replace(destino);
  } catch {
    try {
      window.location.href = destino;
    } catch {
      /* sin API de navegación */
    }
  }
  return true;
}

let recargando = false;

/** Recarga sólo la primera vez en este documento. Devuelve si lo intentó. */
export function recargarUnaVez(): boolean {
  if (typeof window === "undefined" || recargando) return false;
  recargando = true;
  try {
    window.location.reload();
  } catch {
    return false;
  }
  return true;
}
