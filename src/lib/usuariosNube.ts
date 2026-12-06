"use client";

import { getSupabaseClient, getSupabaseSession } from "@/lib/supabase/client";
import type { RolUsuario } from "@/types/models";

/**
 * Lectura y administración de cuentas en `public.usuarios` (Supabase).
 *
 * Solo tiene sentido con sesión activa y rol superadmin: las políticas RLS
 * (`usuarios_select_own_or_super`, `usuarios_update_own_or_super`) son las que
 * realmente autorizan. Acá no se valida nada de seguridad, solo se llama.
 */

const ROLES_VALIDOS: readonly RolUsuario[] = ["superadmin", "admin", "user"];

function normalizarRol(valor: unknown): RolUsuario {
  return ROLES_VALIDOS.includes(valor as RolUsuario)
    ? (valor as RolUsuario)
    : "user";
}

export interface UsuarioNube {
  user_id: string;
  email: string | null;
  nombre: string | null;
  negocio_nombre: string | null;
  telefono: string | null;
  rol: RolUsuario;
  /** App a la que pertenece (null = sin asignar). */
  app_id: string | null;
  creado_en: string | null;
}

export interface ResultadoUsuariosNube {
  ok: boolean;
  usuarios: UsuarioNube[];
  error?: string;
}

/** ¿Hay con qué consultar? (Supabase configurado + sesión). */
async function contexto(): Promise<{
  cliente: NonNullable<ReturnType<typeof getSupabaseClient>> | null;
  userId: string | null;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { cliente: null, userId: null };

  try {
    const sesion = await getSupabaseSession();
    return { cliente, userId: sesion?.user?.id ?? null };
  } catch {
    return { cliente, userId: null };
  }
}

/** Lista todas las cuentas visibles según RLS. */
export async function listarUsuariosNube(): Promise<ResultadoUsuariosNube> {
  const { cliente, userId } = await contexto();
  if (!cliente) {
    return { ok: false, usuarios: [], error: "Supabase no está configurado." };
  }
  if (!userId) {
    return { ok: false, usuarios: [], error: "No hay sesión activa." };
  }

  try {
    const { data, error } = await cliente
      .from("usuarios")
      .select("user_id, email, nombre, negocio_nombre, telefono, rol, app_id, creado_en")
      .order("creado_en", { ascending: true });

    if (error) {
      return { ok: false, usuarios: [], error: error.message };
    }

    const filas = (data ?? []) as Array<Record<string, unknown>>;

    return {
      ok: true,
      usuarios: filas.map((fila) => ({
        user_id: String(fila.user_id),
        email: (fila.email as string | null) ?? null,
        nombre: (fila.nombre as string | null) ?? null,
        negocio_nombre: (fila.negocio_nombre as string | null) ?? null,
        telefono: (fila.telefono as string | null) ?? null,
        rol: normalizarRol(fila.rol),
        app_id: (fila.app_id as string | null) ?? null,
        creado_en: (fila.creado_en as string | null) ?? null,
      })),
    };
  } catch (error) {
    return {
      ok: false,
      usuarios: [],
      error:
        error instanceof Error
          ? error.message
          : "No pudimos leer las cuentas de la nube.",
    };
  }
}

/**
 * Se asegura de que la cuenta que acaba de entrar con Google tenga su fila en
 * `public.usuarios`. No cambia roles: si la fila existe, no toca nada.
 *
 * Es best-effort: si la tabla todavía no está creada o RLS rechaza, la app
 * sigue funcionando como usuario común (`sin-fila` => rol "user").
 */
export async function asegurarUsuarioNube(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const { cliente, userId } = await contexto();
  if (!cliente || !userId) return { ok: false };

  try {
    const sesion = await getSupabaseSession();
    const metadatos = (sesion?.user?.user_metadata ?? {}) as Record<
      string,
      unknown
    >;
    const nombre =
      (typeof metadatos.full_name === "string" && metadatos.full_name) ||
      (typeof metadatos.nombre === "string" && metadatos.nombre) ||
      null;

    const { data, error } = await cliente
      .from("usuarios")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) return { ok: false, error: error.message };
    if (data) return { ok: true };

    const { error: errorAlta } = await cliente.from("usuarios").insert({
      user_id: userId,
      email: sesion?.user?.email ?? null,
      nombre,
      rol: "user",
    });

    // 23505 = carrera con otra pestaña que ya creó la fila. No es un problema.
    if (errorAlta && errorAlta.code !== "23505") {
      return { ok: false, error: errorAlta.message };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "No pudimos preparar tu cuenta en la nube.",
    };
  }
}

/** Cambia el rol de una cuenta (requiere ser superadmin por RLS). */
export async function cambiarRolNube(
  userId: string,
  rol: RolUsuario,
): Promise<{ ok: boolean; error?: string }> {
  const { cliente, userId: sesionId } = await contexto();
  if (!cliente) return { ok: false, error: "Supabase no está configurado." };
  if (!sesionId) return { ok: false, error: "No hay sesión activa." };

  try {
    const { error } = await cliente
      .from("usuarios")
      .update({ rol, actualizado_en: new Date().toISOString() })
      .eq("user_id", userId);

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "No pudimos cambiar el rol en la nube.",
    };
  }
}

export interface ResultadoReclamoSuperadmin {
  ok: boolean;
  motivo?: string;
  error?: string;
}

/**
 * Reclama el rol de superadmin para la cuenta logueada.
 *
 * Solo funciona si todavía NO existe ningún superadmin: la función SQL
 * `reclamar_superadmin()` lo verifica del lado del servidor (SECURITY DEFINER).
 * Es el mecanismo de arranque para que la dueña pueda entrar al panel sin
 * depender de un UPDATE manual en Supabase.
 */
export async function reclamarSuperadmin(): Promise<ResultadoReclamoSuperadmin> {
  const { cliente, userId } = await contexto();
  if (!cliente) {
    return { ok: false, error: "Supabase no está configurado." };
  }
  if (!userId) {
    return { ok: false, error: "No hay sesión activa." };
  }

  try {
    const { data, error } = await cliente.rpc("reclamar_superadmin");
    if (error) {
      return { ok: false, error: error.message };
    }

    const fila = (Array.isArray(data) ? data[0] : data) as {
      ok?: boolean;
      motivo?: string;
      detalle?: string;
    } | null;

    if (!fila) {
      return { ok: false, error: "La función no devolvió un resultado." };
    }

    const motivo = fila.motivo;
    if (motivo === "bootstrap_no_configurado") {
      return {
        ok: false,
        motivo,
        error:
          "El bootstrap de superadmin todavía no tiene un email autorizado. Pedile a soporte que lo configure.",
      };
    }
    if (motivo === "bootstrap_no_autorizado") {
      return {
        ok: false,
        motivo,
        error:
          "Esta cuenta no está autorizada para reclamar el superadmin. Iniciá sesión con la cuenta de la dueña.",
      };
    }
    if (motivo === "ya_existe_superadmin") {
      return {
        ok: false,
        motivo,
        error: "Ya existe una cuenta superadmin. Pedile acceso a esa cuenta.",
      };
    }

    return {
      ok: Boolean(fila.ok),
      motivo,
      error: fila.detalle,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "No pudimos reclamar el acceso de superadmin.",
    };
  }
}
