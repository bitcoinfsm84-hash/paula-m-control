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

/** Cierra la cuenta activa y vuelve a la pantalla de ingreso. */
export function finalizarSalida(): void {
  if (typeof window === "undefined") return;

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

  window.location.replace("/login");
}
