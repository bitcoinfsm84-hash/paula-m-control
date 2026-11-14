"use client";

import { useEffect } from "react";

import { sincronizarAhora } from "@/db/syncEngine";
import {
  ACTIVE_USER_STORAGE_KEY,
  clearActiveUser,
  getActiveUserId,
  getGuestClaimedBy,
  GUEST_USER_ID,
  markGuestClaimed,
  setActiveUserId,
} from "@/lib/session";
import { migrarDatosInvitadoAUsuario } from "@/lib/migracionLocal";
import {
  getSupabaseClient,
  getSupabaseSession,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

/**
 * Mantiene alineada la cuenta activa del dispositivo con la sesión de Supabase.
 *
 * - Si hay sesión y la base activa no corresponde, guarda el uid y recarga para
 *   abrir la IndexedDB exclusiva de esa cuenta (aislamiento multiusuario).
 * - Si la sesión desapareció, vuelve al modo invitado.
 * - Una vez por pestaña empuja/baja datos para traer cambios de otros equipos.
 */
export function SessionGuard() {
  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    let cancelado = false;
    const cliente = getSupabaseClient();

    // En login/registro el formulario ya hace `finalizarIngreso` + recarga.
    // Evitamos que el listener de auth recargue en medio de la migración.
    const enPaginaDeAcceso = () =>
      typeof window !== "undefined" &&
      (window.location.pathname === "/login" ||
        window.location.pathname === "/registro");

    // Otra pestaña inició/cerró sesión: recargamos para abrir la base correcta.
    const suscripcion = cliente?.auth.onAuthStateChange((_evento, sesion) => {
      if (enPaginaDeAcceso()) return;
      const nuevo = sesion?.user?.id ?? GUEST_USER_ID;
      if (nuevo !== getActiveUserId()) window.location.reload();
    });

    const alCambiarStorage = (evento: StorageEvent) => {
      if (evento.key === ACTIVE_USER_STORAGE_KEY) window.location.reload();
    };
    window.addEventListener("storage", alCambiarStorage);

    (async () => {
      const sesion = await getSupabaseSession();
      if (cancelado) return;

      const uid = sesion?.user?.id ?? null;
      const activo = getActiveUserId();

      if (!uid) {
        if (activo !== GUEST_USER_ID) {
          clearActiveUser();
          window.location.reload();
        }
        return;
      }

      if (activo !== uid) {
        try {
          if (activo === GUEST_USER_ID && !getGuestClaimedBy()) {
            await migrarDatosInvitadoAUsuario(uid);
            markGuestClaimed(uid);
          }
          setActiveUserId(uid);
        } catch (error) {
          console.error("[sesión] no se pudo preparar la cuenta", error);
          setActiveUserId(uid);
        }
        window.location.reload();
        return;
      }

      try {
        const clave = `pm.sync.hecho.${uid}`;
        if (!window.sessionStorage.getItem(clave)) {
          window.sessionStorage.setItem(clave, "1");
          void sincronizarAhora().catch(() => undefined);
        }
      } catch {
        /* sessionStorage bloqueado */
      }
    })();

    return () => {
      cancelado = true;
      suscripcion?.data.subscription.unsubscribe();
      window.removeEventListener("storage", alCambiarStorage);
    };
  }, []);

  return null;
}
