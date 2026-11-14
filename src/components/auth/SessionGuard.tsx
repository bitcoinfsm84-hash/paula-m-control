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
  MIGRACION_PENDIENTE_KEY,
  setActiveUserId,
} from "@/lib/session";
import { migrarDatosInvitadoAUsuario } from "@/lib/migracionLocal";
import {
  getSupabaseClient,
  getSupabaseSessionConTiempo,
  isSupabaseConfigured,
  tieneCookieDeSesionSupabase,
} from "@/lib/supabase/client";
import { asegurarUsuarioNube } from "@/lib/usuariosNube";

function irAlLogin(): void {
  if (typeof window === "undefined") return;

  const actual = `${window.location.pathname}${window.location.search}`;
  if (actual.startsWith("/login")) return;

  window.location.replace(`/login?next=${encodeURIComponent(actual)}`);
}

function avisarMigracion(migrados: number): void {
  if (migrados <= 0) return;
  try {
    window.localStorage.setItem(
      MIGRACION_PENDIENTE_KEY,
      JSON.stringify({ migrados, cuando: new Date().toISOString() }),
    );
  } catch {
    /* almacenamiento bloqueado */
  }
}

/**
 * Mantiene alineada la cuenta activa del dispositivo con la sesión de Google.
 *
 * - La app ya no funciona en modo invitado: si no hay sesión, se va a `/login`.
 * - En el primer ingreso, los datos que estaban cargados en el modo invitado
 *   (las "pruebas" del dispositivo) se importan a la base exclusiva de esa
 *   cuenta, se avisa con un toast y recién después se recarga. Así no se pierde
 *   nada de lo ya cargado.
 * - Una vez por pestaña empuja/baja datos para traer cambios de otros equipos.
 */
export function SessionGuard() {
  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    let cancelado = false;
    let inicializado = false;
    const cliente = getSupabaseClient();

    const alCambiarStorage = (evento: StorageEvent) => {
      if (evento.key === ACTIVE_USER_STORAGE_KEY) window.location.reload();
    };
    window.addEventListener("storage", alCambiarStorage);

    const suscripcion = cliente?.auth.onAuthStateChange((evento, sesion) => {
      if (cancelado) return;

      if (evento === "SIGNED_OUT") {
        clearActiveUser();
        irAlLogin();
        return;
      }

      // Después de la comprobación inicial, otra pestaña puede iniciar sesión.
      if (
        evento === "SIGNED_IN" &&
        inicializado &&
        sesion?.user?.id &&
        sesion.user.id !== getActiveUserId()
      ) {
        window.location.reload();
      }
    });

    (async () => {
      const sesion = await getSupabaseSessionConTiempo(6000);
      if (cancelado) return;

      const uid = sesion?.user?.id ?? null;
      inicializado = true;

      if (!uid) {
        // Si hay cookie pero Supabase no respondió (sin red), no expulsamos a
        // alguien que ya había entrado: AuthGate y RLS deciden el resto.
        if (tieneCookieDeSesionSupabase()) return;

        if (getActiveUserId() !== GUEST_USER_ID) clearActiveUser();
        irAlLogin();
        return;
      }

      const activo = getActiveUserId();

      if (activo !== uid) {
        const veniaDelModoInvitado = activo === GUEST_USER_ID;

        try {
          if (veniaDelModoInvitado && !getGuestClaimedBy()) {
            const migrados = await migrarDatosInvitadoAUsuario(uid);
            markGuestClaimed(uid);
            avisarMigracion(migrados);
          }
        } catch (error) {
          console.error("[sesión] no se pudo preparar la cuenta", error);
        }

        setActiveUserId(uid);
        window.location.reload();
        return;
      }

      try {
        const clave = `pm.sync.hecho.${uid}`;
        if (!window.sessionStorage.getItem(clave)) {
          window.sessionStorage.setItem(clave, "1");
          void sincronizarAhora().catch(() => undefined);
          void asegurarUsuarioNube().catch(() => undefined);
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
