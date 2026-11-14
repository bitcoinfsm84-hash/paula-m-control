"use client";

import { db } from "@/db/dexie";
import { getSupabaseClient, getSupabaseSession } from "@/lib/supabase/client";
import type { RolUsuario } from "@/types/models";

/**
 * Rol real del usuario, leído desde Supabase.
 *
 * La app es local-first y usa una IndexedDB por cuenta, así que la tabla local
 * `usuarios` no puede saber quién sos cuando recién iniciás sesión. El rol
 * autoritativo vive en `public.usuarios` (RLS deja leer tu propia fila) y acá se
 * consulta una vez por sesión, se cachea en `settings` y se usa como fuente de
 * verdad mientras haya sesión activa.
 *
 * Sin sesión (modo invitado) manda el rol local del panel de prueba.
 */

/** Clave de `settings` donde queda cacheado el último rol leído de la nube. */
export const ROL_REMOTO_KEY = "app.usuario.rol.remoto";

export interface RolRemoto {
  user_id: string;
  email: string | null;
  nombre: string | null;
  rol: RolUsuario;
  /** Cuándo se leyó por última vez (ISO). */
  consultado_en: string;
}

export type EstadoRolRemoto =
  | "sin-configurar"
  | "sin-sesion"
  | "sin-fila"
  | "ok"
  | "error";

export interface ResultadoRolRemoto {
  estado: EstadoRolRemoto;
  /** Rol vigente (de la nube o del cache). */
  rol: RolRemoto | null;
  /** Email de la sesión, aunque todavía no exista fila en `usuarios`. */
  email?: string | null;
  /** Mensaje legible cuando algo falló. */
  error?: string;
}

const ROLES_VALIDOS: readonly RolUsuario[] = ["superadmin", "admin", "user"];

/** Nunca confiamos en un rol desconocido: cae a "user". */
function normalizarRol(valor: unknown): RolUsuario {
  return ROLES_VALIDOS.includes(valor as RolUsuario)
    ? (valor as RolUsuario)
    : "user";
}

/** Último rol guardado en este dispositivo (sirve sin conexión). */
export async function leerRolRemotoCache(): Promise<RolRemoto | null> {
  try {
    const fila = await db.settings.get(ROL_REMOTO_KEY);
    if (!fila?.value) return null;

    const datos = JSON.parse(fila.value) as Partial<RolRemoto>;
    if (!datos?.user_id) return null;

    return {
      user_id: String(datos.user_id),
      email: datos.email ?? null,
      nombre: datos.nombre ?? null,
      rol: normalizarRol(datos.rol),
      consultado_en:
        typeof datos.consultado_en === "string"
          ? datos.consultado_en
          : new Date(0).toISOString(),
    };
  } catch {
    return null;
  }
}

async function guardarRolRemoto(rol: RolRemoto): Promise<void> {
  try {
    await db.settings.put({
      key: ROL_REMOTO_KEY,
      value: JSON.stringify(rol),
      updated_at: new Date().toISOString(),
    });
  } catch {
    // Si no se puede persistir, igual devolvemos el rol a la UI.
  }
}

/** Borra el cache (al cerrar sesión). */
export async function limpiarRolRemoto(): Promise<void> {
  try {
    await db.settings.delete(ROL_REMOTO_KEY);
  } catch {
    /* ignorado */
  }
}

/**
 * Consulta el rol en Supabase.
 *
 * Nunca lanza: devuelve un estado explícito para que la UI decida. Si la red o
 * la tabla fallan, cae al último rol cacheado.
 */
export async function consultarRolRemoto(): Promise<ResultadoRolRemoto> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return { estado: "sin-configurar", rol: await leerRolRemotoCache() };
  }

  let usuarioId: string | null = null;
  let emailSesion: string | null = null;

  try {
    const sesion = await getSupabaseSession();
    usuarioId = sesion?.user?.id ?? null;
    emailSesion = sesion?.user?.email ?? null;
  } catch {
    usuarioId = null;
  }

  if (!usuarioId) {
    // Sin sesión no hay rol remoto: el panel usa el rol local de prueba.
    return { estado: "sin-sesion", rol: null, email: null };
  }

  try {
    const { data, error } = await cliente
      .from("usuarios")
      .select("user_id, email, nombre, rol")
      .eq("user_id", usuarioId)
      .maybeSingle();

    if (error) {
      return {
        estado: "error",
        rol: await leerRolRemotoCache(),
        email: emailSesion,
        error: error.message,
      };
    }

    if (!data) {
      // La cuenta existe en auth pero no tiene fila en `usuarios`.
      return { estado: "sin-fila", rol: null, email: emailSesion };
    }

    const fila = data as {
      user_id: string;
      email: string | null;
      nombre: string | null;
      rol: unknown;
    };

    const rol: RolRemoto = {
      user_id: String(fila.user_id),
      email: fila.email ?? emailSesion,
      nombre: fila.nombre ?? null,
      rol: normalizarRol(fila.rol),
      consultado_en: new Date().toISOString(),
    };

    await guardarRolRemoto(rol);
    return { estado: "ok", rol, email: rol.email };
  } catch (error) {
    return {
      estado: "error",
      rol: await leerRolRemotoCache(),
      email: emailSesion,
      error:
        error instanceof Error
          ? error.message
          : "No pudimos leer tu rol en la nube.",
    };
  }
}
