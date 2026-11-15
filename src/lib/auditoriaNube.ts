"use client";

import { getSupabaseClient, getSupabaseSession } from "@/lib/supabase/client";
import { limpiarTextoBusqueda } from "@/lib/busqueda";

/**
 * Auditoría y soporte del panel superadmin.
 *
 * La auditoría de cambios de cuentas/apps la escriben **triggers** en Postgres:
 * no depende de esta capa. Acá solo se lee, y se anotan los eventos que no
 * cambian filas (ver una cuenta como soporte, cerrar sesiones).
 */

export interface EventoAuditoria {
  id: number;
  creado_en: string;
  actor_email: string | null;
  accion: string;
  entidad: string | null;
  entidad_email: string | null;
  app_id: string | null;
  detalle: Record<string, unknown>;
}

export interface ResultadoAuditoria {
  ok: boolean;
  eventos: EventoAuditoria[];
  error?: string;
}

export interface FiltrosAuditoria {
  accion?: string;
  texto?: string;
  limite?: number;
}

/** Acciones conocidas, para el selector de filtros. */
export const ACCIONES_AUDITORIA: ReadonlyArray<{ value: string; label: string }> = [
  { value: "", label: "Todas" },
  { value: "cuenta_rol", label: "Cambio de rol" },
  { value: "cuenta_app", label: "Cambio de app" },
  { value: "cuenta_alta", label: "Alta de cuenta" },
  { value: "cuenta_baja", label: "Baja de cuenta" },
  { value: "app_alta", label: "Alta de app" },
  { value: "app_pausada", label: "App pausada" },
  { value: "app_activada", label: "App activada" },
  { value: "app_renombrada", label: "App renombrada" },
  { value: "soporte_ver_cuenta", label: "Soporte: ver cuenta" },
  { value: "sesiones_cerradas", label: "Sesiones cerradas" },
];

export function etiquetaAccion(accion: string): string {
  return (
    ACCIONES_AUDITORIA.find((opcion) => opcion.value === accion)?.label ?? accion
  );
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

/** Texto libre seguro para un filtro `ilike` (sin comodines ni separadores). */
function limpiarTexto(texto: string): string {
  return limpiarTextoBusqueda(texto, 80);
}

export async function listarAuditoria(
  filtros: FiltrosAuditoria = {},
): Promise<ResultadoAuditoria> {
  const { cliente, userId } = await contexto();
  if (!cliente) {
    return { ok: false, eventos: [], error: "Supabase no está configurado." };
  }
  if (!userId) return { ok: false, eventos: [], error: "No hay sesión activa." };

  const limite = Math.min(Math.max(filtros.limite ?? 100, 1), 300);

  try {
    let consulta = cliente
      .from("audit_log")
      .select(
        "id, creado_en, actor_email, accion, entidad, entidad_email, app_id, detalle",
      )
      .order("creado_en", { ascending: false })
      .limit(limite);

    if (filtros.accion) consulta = consulta.eq("accion", filtros.accion);

    const texto = limpiarTexto(filtros.texto ?? "");
    if (texto) {
      consulta = consulta.or(
        `entidad_email.ilike.%${texto}%,actor_email.ilike.%${texto}%,accion.ilike.%${texto}%`,
      );
    }

    const { data, error } = await consulta;
    if (error) return { ok: false, eventos: [], error: error.message };

    const filas = (data ?? []) as Array<Record<string, unknown>>;

    return {
      ok: true,
      eventos: filas.map((fila) => ({
        id: Number(fila.id),
        creado_en: String(fila.creado_en ?? ""),
        actor_email: (fila.actor_email as string | null) ?? null,
        accion: String(fila.accion ?? ""),
        entidad: (fila.entidad as string | null) ?? null,
        entidad_email: (fila.entidad_email as string | null) ?? null,
        app_id: (fila.app_id as string | null) ?? null,
        detalle:
          (fila.detalle as Record<string, unknown> | null) ?? {},
      })),
    };
  } catch (error) {
    return {
      ok: false,
      eventos: [],
      error:
        error instanceof Error ? error.message : "No pudimos leer la auditoría.",
    };
  }
}

export interface ResumenCuenta {
  user_id: string;
  email: string | null;
  nombre: string | null;
  negocio_nombre: string | null;
  rol: string | null;
  app_id: string | null;
  creado_en: string | null;
  clientes: number;
  productos: number;
  ventas: number;
  cuotas: number;
  pagos: number;
  cierres: number;
}

/**
 * Resumen de solo lectura de una cuenta (RPC `resumen_cuenta`).
 * El servidor exige motivo y deja el acceso registrado en `audit_log`.
 */
export async function verResumenCuenta(
  userId: string,
  motivo: string,
): Promise<{ ok: boolean; resumen?: ResumenCuenta; error?: string }> {
  const { cliente, userId: sesionId } = await contexto();
  if (!cliente) return { ok: false, error: "Supabase no está configurado." };
  if (!sesionId) return { ok: false, error: "No hay sesión activa." };

  try {
    const { data, error } = await cliente.rpc("resumen_cuenta", {
      target: userId,
      motivo,
    });

    if (error) return { ok: false, error: error.message };
    if (!data) return { ok: false, error: "La cuenta no tiene datos." };

    const fila = data as Record<string, unknown>;

    return {
      ok: true,
      resumen: {
        user_id: String(fila.user_id ?? userId),
        email: (fila.email as string | null) ?? null,
        nombre: (fila.nombre as string | null) ?? null,
        negocio_nombre: (fila.negocio_nombre as string | null) ?? null,
        rol: (fila.rol as string | null) ?? null,
        app_id: (fila.app_id as string | null) ?? null,
        creado_en: (fila.creado_en as string | null) ?? null,
        clientes: Number(fila.clientes ?? 0),
        productos: Number(fila.productos ?? 0),
        ventas: Number(fila.ventas ?? 0),
        cuotas: Number(fila.cuotas ?? 0),
        pagos: Number(fila.pagos ?? 0),
        cierres: Number(fila.cierres ?? 0),
      },
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "No pudimos leer el resumen de la cuenta.",
    };
  }
}

/** Anota un evento propio del panel en la auditoría. */
export async function registrarEvento(
  accion: string,
  detalle: Record<string, unknown> = {},
): Promise<{ ok: boolean; error?: string }> {
  const { cliente, userId } = await contexto();
  if (!cliente) return { ok: false, error: "Supabase no está configurado." };
  if (!userId) return { ok: false, error: "No hay sesión activa." };

  try {
    const { error } = await cliente.from("audit_log").insert({
      actor_user_id: userId,
      accion,
      entidad: "panel",
      detalle,
    });

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "No pudimos anotar el evento.",
    };
  }
}

export interface EstadoSeguridad {
  sesion: boolean;
  /** Nivel de garantía actual: aal1 (solo sesión) o aal2 (con 2FA). */
  nivelActual: string | null;
  /** Nivel que pide la cuenta: si es aal2, falta verificar el segundo factor. */
  nivelSiguiente: string | null;
}

/** Estado de la sesión y del segundo factor (2FA/TOTP). */
export async function estadoSeguridad(): Promise<EstadoSeguridad> {
  const { cliente, userId } = await contexto();
  if (!cliente) {
    return { sesion: false, nivelActual: null, nivelSiguiente: null };
  }

  try {
    const { data } = await cliente.auth.mfa.getAuthenticatorAssuranceLevel();
    return {
      sesion: Boolean(userId),
      nivelActual: data?.currentLevel ?? null,
      nivelSiguiente: data?.nextLevel ?? null,
    };
  } catch {
    return { sesion: Boolean(userId), nivelActual: null, nivelSiguiente: null };
  }
}

/** Cierra la sesión en todos los dispositivos. */
export async function cerrarTodasLasSesiones(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const { cliente } = await contexto();
  if (!cliente) return { ok: false, error: "Supabase no está configurado." };

  try {
    const { error } = await cliente.auth.signOut({ scope: "global" });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "No pudimos cerrar las sesiones.",
    };
  }
}
