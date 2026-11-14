"use client";

import { getSupabaseClient, getSupabaseSession } from "@/lib/supabase/client";

/**
 * Apps (locales/negocios) administradas desde el panel superadmin.
 *
 * Viven solo en Supabase: son el registro central de qué apps existen y quién
 * pertenece a cada una (`usuarios.app_id`). Las políticas RLS permiten leer a
 * cualquier cuenta logueada y escribir solo a superadmins.
 */

export interface AppNube {
  id: string;
  nombre: string;
  slug: string;
  activo: boolean;
  creado_en: string | null;
}

export interface ResultadoAppsNube {
  ok: boolean;
  apps: AppNube[];
  error?: string;
}

async function contexto() {
  const cliente = getSupabaseClient();
  if (!cliente) return { cliente: null, userId: null as string | null };

  try {
    const sesion = await getSupabaseSession();
    return { cliente, userId: sesion?.user?.id ?? null };
  } catch {
    return { cliente, userId: null as string | null };
  }
}

/** Convierte un nombre en slug estable ("Local Centro" → "local-centro"). */
export function slugDe(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export async function listarAppsNube(): Promise<ResultadoAppsNube> {
  const { cliente, userId } = await contexto();
  if (!cliente) {
    return { ok: false, apps: [], error: "Supabase no está configurado." };
  }
  if (!userId) return { ok: false, apps: [], error: "No hay sesión activa." };

  try {
    const { data, error } = await cliente
      .from("apps")
      .select("id, nombre, slug, activo, creado_en")
      .order("creado_en", { ascending: true });

    if (error) return { ok: false, apps: [], error: error.message };

    const filas = (data ?? []) as Array<Record<string, unknown>>;

    return {
      ok: true,
      apps: filas.map((fila) => ({
        id: String(fila.id),
        nombre: String(fila.nombre ?? ""),
        slug: String(fila.slug ?? ""),
        activo: Boolean(fila.activo ?? true),
        creado_en: (fila.creado_en as string | null) ?? null,
      })),
    };
  } catch (error) {
    return {
      ok: false,
      apps: [],
      error:
        error instanceof Error ? error.message : "No pudimos leer las apps.",
    };
  }
}

export async function crearAppNube(
  nombre: string,
): Promise<{ ok: boolean; error?: string }> {
  const { cliente, userId } = await contexto();
  if (!cliente) return { ok: false, error: "Supabase no está configurado." };
  if (!userId) return { ok: false, error: "No hay sesión activa." };

  const limpio = nombre.trim();
  if (!limpio) return { ok: false, error: "Poné un nombre para la app." };

  const slug = slugDe(limpio) || `app-${Date.now()}`;

  try {
    const { error } = await cliente
      .from("apps")
      .insert({ nombre: limpio, slug });

    if (error) {
      if (error.code === "23505") {
        return { ok: false, error: `Ya existe una app con el slug "${slug}".` };
      }
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "No pudimos crear la app.",
    };
  }
}

export async function cambiarActivoAppNube(
  id: string,
  activo: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const { cliente, userId } = await contexto();
  if (!cliente) return { ok: false, error: "Supabase no está configurado." };
  if (!userId) return { ok: false, error: "No hay sesión activa." };

  try {
    const { error } = await cliente
      .from("apps")
      .update({ activo, actualizado_en: new Date().toISOString() })
      .eq("id", id);

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "No pudimos actualizar la app.",
    };
  }
}

/** Asigna (o quita, con `null`) la app de una cuenta. */
export async function asignarAppAUsuario(
  userId: string,
  appId: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const { cliente, userId: sesionId } = await contexto();
  if (!cliente) return { ok: false, error: "Supabase no está configurado." };
  if (!sesionId) return { ok: false, error: "No hay sesión activa." };

  try {
    const { error } = await cliente
      .from("usuarios")
      .update({
        app_id: appId,
        actualizado_en: new Date().toISOString(),
      })
      .eq("user_id", userId);

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "No pudimos asignar la app.",
    };
  }
}
