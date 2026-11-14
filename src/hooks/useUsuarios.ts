"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useDexieLiveQueryWithTimeout } from "@/hooks/useLiveQueryWithTimeout";
import { db, openDatabase } from "@/db/dexie";
import {
  consultarRolRemoto,
  type ResultadoRolRemoto,
} from "@/lib/rolRemoto";
import {
  listarUsuariosNube,
  type ResultadoUsuariosNube,
} from "@/lib/usuariosNube";
import { listarAppsNube, type ResultadoAppsNube } from "@/lib/appsNube";
import type { RolUsuario, Usuario } from "@/types/models";

/**
 * Usuarios y roles (panel de superadmin).
 *
 * La app es offline-first: los usuarios viven en IndexedDB y se encolan para
 * Supabase cuando hay sesión. El usuario "activo" se guarda como una clave en
 * `settings` para poder gatear el panel sin depender del login todavía.
 */

/** Clave de settings donde se guarda el id del usuario activo. */
export const USUARIO_ACTIVO_KEY = "app.usuario.activo";

/**
 * Usuario de prueba con rol superadmin.
 *
 * Id fijo para que la semilla sea idempotente: si ya existe, no se duplica.
 * Sirve para probar el panel sin crear cuentas reales en Supabase.
 */
export const USUARIO_SUPERADMIN_DEMO: Usuario = {
  id: "demo-superadmin",
  user_id: "demo-superadmin",
  email: "superadmin@demo.local",
  nombre: "Superadmin Demo",
  negocio_nombre: "Paula M control",
  telefono: "5491100000000",
  rol: "superadmin",
  creado_en: "2026-01-01T00:00:00.000Z",
  actualizado_en: "2026-01-01T00:00:00.000Z",
};

/** Usuario de prueba común (para comparar permisos en el panel). */
export const USUARIO_COMUN_DEMO: Usuario = {
  id: "demo-usuario",
  user_id: "demo-usuario",
  email: "usuario@demo.local",
  nombre: "Usuario Demo",
  negocio_nombre: "Local de prueba",
  rol: "user",
  creado_en: "2026-01-01T00:00:00.000Z",
  actualizado_en: "2026-01-01T00:00:00.000Z",
};

export interface UsuarioInput {
  email: string;
  nombre: string;
  negocio_nombre?: string;
  telefono?: string;
  rol: RolUsuario;
}

/* -------------------------------------------------------------------------- */
/* Lecturas                                                                   */
/* -------------------------------------------------------------------------- */

export async function listarUsuarios(): Promise<Usuario[]> {
  const filas = await db.usuarios.toArray();
  return filas.sort((a, b) => a.creado_en.localeCompare(b.creado_en));
}

/** Devuelve el usuario activo, o null si todavía no hay ninguno. */
export async function obtenerUsuarioActivo(): Promise<Usuario | null> {
  const fila = await db.settings.get(USUARIO_ACTIVO_KEY);
  if (!fila?.value) return null;

  const usuario = await db.usuarios.get(fila.value);
  return usuario ?? null;
}

/** ¿El usuario activo tiene rol superadmin? */
export async function esSuperadmin(): Promise<boolean> {
  const usuario = await obtenerUsuarioActivo();
  return usuario?.rol === "superadmin";
}

/* -------------------------------------------------------------------------- */
/* Escrituras                                                                 */
/* -------------------------------------------------------------------------- */

export async function crearUsuario(input: UsuarioInput): Promise<Usuario> {
  await openDatabase();

  const ahora = new Date().toISOString();
  const usuario: Usuario = {
    id: crypto.randomUUID(),
    user_id: crypto.randomUUID(),
    email: input.email.trim() || null,
    nombre: input.nombre.trim() || null,
    negocio_nombre: input.negocio_nombre?.trim() || undefined,
    telefono: input.telefono?.trim() || undefined,
    rol: input.rol,
    creado_en: ahora,
    actualizado_en: ahora,
  };

  await db.usuarios.put(usuario);
  return usuario;
}

export async function actualizarUsuario(
  id: string,
  cambios: Partial<Omit<Usuario, "id" | "creado_en">>,
): Promise<Usuario | null> {
  await openDatabase();

  const actual = await db.usuarios.get(id);
  if (!actual) return null;

  const actualizado: Usuario = {
    ...actual,
    ...cambios,
    id: actual.id,
    creado_en: actual.creado_en,
    actualizado_en: new Date().toISOString(),
  };

  await db.usuarios.put(actualizado);
  return actualizado;
}

export async function eliminarUsuario(id: string): Promise<boolean> {
  await openDatabase();

  const actual = await db.usuarios.get(id);
  if (!actual) return false;

  await db.usuarios.delete(id);

  // Si borramos el usuario activo, dejamos el superadmin demo como respaldo.
  const activo = await db.settings.get(USUARIO_ACTIVO_KEY);
  if (activo?.value === id) {
    await db.settings.put({
      key: USUARIO_ACTIVO_KEY,
      value: USUARIO_SUPERADMIN_DEMO.id,
      updated_at: new Date().toISOString(),
    });
  }

  return true;
}

export async function activarUsuario(id: string): Promise<boolean> {
  await openDatabase();
  const usuario = await db.usuarios.get(id);
  if (!usuario) return false;

  await db.settings.put({
    key: USUARIO_ACTIVO_KEY,
    value: id,
    updated_at: new Date().toISOString(),
  });

  return true;
}

/**
 * Siembra el usuario superadmin de prueba (y el usuario común) una sola vez.
 * Es idempotente: no pisa filas existentes.
 */
export async function sembrarUsuariosDemo(): Promise<{
  creados: number;
  superadminId: string;
}> {
  await openDatabase();

  const ahora = new Date().toISOString();
  let creados = 0;

  for (const usuario of [USUARIO_SUPERADMIN_DEMO, USUARIO_COMUN_DEMO]) {
    const existente = await db.usuarios.get(usuario.id);
    if (!existente) {
      await db.usuarios.put({ ...usuario, creado_en: ahora, actualizado_en: ahora });
      creados += 1;
    }
  }

  // Garantiza que haya un usuario activo con permisos de superadmin.
  const activo = await db.settings.get(USUARIO_ACTIVO_KEY);
  const activoValido = activo?.value
    ? await db.usuarios.get(activo.value)
    : undefined;

  if (!activoValido || activoValido.rol !== "superadmin") {
    await db.settings.put({
      key: USUARIO_ACTIVO_KEY,
      value: USUARIO_SUPERADMIN_DEMO.id,
      updated_at: ahora,
    });
  }

  return { creados, superadminId: USUARIO_SUPERADMIN_DEMO.id };
}

/* -------------------------------------------------------------------------- */
/* Hooks                                                                      */
/* -------------------------------------------------------------------------- */

/** Lista reactiva de usuarios. */
export function useUsuarios(): Usuario[] | undefined {
  const { data } = useDexieLiveQueryWithTimeout(() => listarUsuarios(), []);
  return data;
}

/** Usuario activo como hook reactivo. */
export function useUsuarioActivo(): Usuario | null | undefined {
  const { data } = useDexieLiveQueryWithTimeout(() => obtenerUsuarioActivo(), []);
  return data;
}

export interface RolRemotoHook {
  /** Resultado de la última consulta; `null` mientras carga. */
  resultado: ResultadoRolRemoto | null;
  /** Vuelve a consultar la nube. */
  refrescar: () => Promise<void>;
  refrescando: boolean;
}

/**
 * Rol del usuario logueado, leído de Supabase (`public.usuarios`).
 *
 * Se consulta al montar y se puede refrescar a mano. Sin sesión devuelve
 * `estado: "sin-sesion"`, que el panel interpreta como "modo local de prueba".
 */
export function useRolRemoto(): RolRemotoHook {
  const [resultado, setResultado] = useState<ResultadoRolRemoto | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const ejecutar = useCallback(async () => {
    const siguiente = await consultarRolRemoto();
    setResultado(siguiente);
  }, []);

  useEffect(() => {
    let activo = true;

    consultarRolRemoto().then((siguiente) => {
      if (activo) setResultado(siguiente);
    });

    return () => {
      activo = false;
    };
  }, []);

  const refrescar = useCallback(async () => {
    setRefrescando(true);
    try {
      await ejecutar();
    } finally {
      setRefrescando(false);
    }
  }, [ejecutar]);

  return { resultado, refrescar, refrescando };
}

export type FuenteRol = "nube" | "local" | "ninguna";

export interface AccesoSuperadmin {
  /** undefined mientras se resuelve (para mostrar carga, no denegar). */
  esSuperadmin: boolean | undefined;
  /** De dónde salió el rol que se está usando. */
  fuente: FuenteRol;
  /** Rol efectivo, si hay. */
  rol: RolUsuario | null;
  /** Email/nombre de la cuenta con sesión (o de la activa local). */
  cuenta: string | null;
  /** Estado crudo de la consulta remota (para mostrar diagnósticos). */
  remoto: ResultadoRolRemoto | null;
  refrescar: () => Promise<void>;
  refrescando: boolean;
}

/**
 * Resuelve el acceso al panel combinando la nube y el modo local:
 *
 * 1. Con sesión: manda `public.usuarios` (rol real).
 * 2. Con sesión pero sin fila / error de red: usa el último rol cacheado.
 * 3. Sin sesión: manda el usuario local de prueba del dispositivo.
 */
export function useAccesoSuperadmin(): AccesoSuperadmin {
  const local = useUsuarioActivo();
  const { resultado, refrescar, refrescando } = useRolRemoto();

  const decision = useMemo<{
    esSuperadmin: boolean | undefined;
    fuente: FuenteRol;
    rol: RolUsuario | null;
    cuenta: string | null;
  }>(() => {
    // Todavía no sabemos si hay sesión ni cuál es el usuario local.
    if (!resultado) return { esSuperadmin: undefined, fuente: "ninguna", rol: null, cuenta: null };

    const { estado, rol } = resultado;

    // Con sesión y rol leído de la nube: es la fuente de verdad.
    if (estado === "ok" && rol) {
      return {
        esSuperadmin: rol.rol === "superadmin",
        fuente: "nube",
        rol: rol.rol,
        cuenta: rol.email ?? rol.nombre ?? null,
      };
    }

    // Con sesión pero sin fila en `usuarios`: la cuenta no tiene rol asignado.
    if (estado === "sin-fila") {
      return { esSuperadmin: false, fuente: "nube", rol: null, cuenta: null };
    }

    // Error de red/tabla: si hay cache de esta sesión, lo usamos.
    if ((estado === "error" || estado === "sin-configurar") && rol) {
      return {
        esSuperadmin: rol.rol === "superadmin",
        fuente: "nube",
        rol: rol.rol,
        cuenta: rol.email ?? rol.nombre ?? null,
      };
    }

    // Error sin cache: negamos (no abrimos el panel "por las dudas").
    if (estado === "error") {
      return { esSuperadmin: false, fuente: "nube", rol: null, cuenta: null };
    }

    // Sin sesión (o sin Supabase): modo local de prueba.
    if (estado === "sin-sesion" || estado === "sin-configurar") {
      if (local === undefined) {
        return { esSuperadmin: undefined, fuente: "ninguna", rol: null, cuenta: null };
      }
      return {
        esSuperadmin: local?.rol === "superadmin",
        fuente: local ? "local" : "ninguna",
        rol: local?.rol ?? null,
        cuenta: local ? local.nombre ?? local.email ?? null : null,
      };
    }

    return { esSuperadmin: undefined, fuente: "ninguna", rol: null, cuenta: null };
  }, [local, resultado]);

  return {
    ...decision,
    remoto: resultado,
    refrescar,
    refrescando,
  };
}

/** ¿El usuario activo es superadmin? (undefined mientras carga) */
export function useEsSuperadmin(): boolean | undefined {
  return useAccesoSuperadmin().esSuperadmin;
}

export interface UsuariosNubeHook {
  resultado: ResultadoUsuariosNube | null;
  cargando: boolean;
  recargar: () => Promise<void>;
}

/**
 * Cuentas reales de `public.usuarios`, para gestionarlas cuando hay sesión.
 *
 * Si `habilitado` es false (sin sesión o sin rol superadmin) no consulta nada:
 * la API las rechazaría igual por RLS.
 */
export function useUsuariosNube(habilitado: boolean): UsuariosNubeHook {
  const [resultado, setResultado] = useState<ResultadoUsuariosNube | null>(null);
  const [cargando, setCargando] = useState(false);

  const recargar = useCallback(async () => {
    if (!habilitado) {
      setResultado(null);
      return;
    }

    setCargando(true);
    try {
      setResultado(await listarUsuariosNube());
    } finally {
      setCargando(false);
    }
  }, [habilitado]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  return { resultado, cargando, recargar };
}

export interface AppsNubeHook {
  resultado: ResultadoAppsNube | null;
  cargando: boolean;
  recargar: () => Promise<void>;
}

/** Apps registradas en Supabase (solo tiene sentido con sesión superadmin). */
export function useAppsNube(habilitado: boolean): AppsNubeHook {
  const [resultado, setResultado] = useState<ResultadoAppsNube | null>(null);
  const [cargando, setCargando] = useState(false);

  const recargar = useCallback(async () => {
    if (!habilitado) {
      setResultado(null);
      return;
    }

    setCargando(true);
    try {
      setResultado(await listarAppsNube());
    } finally {
      setCargando(false);
    }
  }, [habilitado]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  return { resultado, cargando, recargar };
}
