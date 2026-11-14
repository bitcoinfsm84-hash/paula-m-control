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

/** Cierra la cuenta activa y vuelve al modo invitado (base distinta). */
export function finalizarSalida(): void {
  clearActiveUser();
  if (typeof window !== "undefined") {
    window.location.replace("/login");
  }
}
