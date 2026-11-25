import { getSupabaseClient } from "@/lib/supabase/client";
import {
  esEstadoSolicitud,
  normalizarNotas,
  type EstadoSolicitud,
} from "./solicitudEstado";

export type { EstadoSolicitud } from "./solicitudEstado";

/**
 * Lectura de solicitudes de acceso ("Empezá con tu boutique") para superadmin.
 *
 * La tabla `public.solicitudes_acceso` sólo se escribe por RPC y no se puede
 * leer con la anon key: la lectura va por `admin_solicitudes_acceso(p_limit)`
 * (SECURITY DEFINER + `es_superadmin()`), que ya existe desde la Fase 75.
 *
 * Fase 84 agrega `actualizar_solicitud_acceso` para cambiar estado y notas
 * desde el panel. Nunca lanza: devuelve un resultado tipado (mismo criterio
 * que `suscripcionNube`). Si la migración no está aplicada, el motivo es
 * `sin_sql` para que la UI lo explique.
 */

export interface SolicitudAccesoAdmin {
  id: string;
  creadoEn: string | null;
  nombre: string;
  whatsapp: string;
  negocioNombre: string;
  rubro: string;
  /** Fase 79: sólo llega si la migración del detalle está aplicada. */
  rubroDetalle: string | null;
  equipo: string;
  trabajoActual: string[];
  origen: string;
  estado: EstadoSolicitud;
  notas: string | null;
  /** `true` cuando la persona ya creó la cuenta con Google. */
  vinculada: boolean;
}

export interface ResultadoSolicitudesAdmin {
  ok: boolean;
  solicitudes: SolicitudAccesoAdmin[];
  /** `sin_config` | `sin_sql` | `error` */
  motivo?: string;
  error?: string;
}

function comoObjeto(valor: unknown): Record<string, unknown> | null {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return null;
  }
  return valor as Record<string, unknown>;
}

function texto(valor: unknown): string | null {
  const limpio = String(valor ?? "").trim();
  return limpio ? limpio : null;
}

function listaTexto(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor
    .map((item) => texto(item))
    .filter((item): item is string => item !== null);
}

function estadoDe(valor: unknown): EstadoSolicitud {
  const estado = texto(valor);
  return esEstadoSolicitud(estado) ? estado : "nuevo";
}

/** ¿El error significa que la RPC todavía no existe en la base? */
function esFuncionInexistente(error: {
  code?: string | null;
  message?: string | null;
} | null | undefined): boolean {
  if (!error) return false;
  const mensaje = String(error.message ?? "").toLowerCase();
  return (
    error.code === "42883" ||
    error.code === "42P01" ||
    error.code === "PGRST202" ||
    error.code === "PGRST205" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

function parseSolicitud(valor: unknown): SolicitudAccesoAdmin | null {
  const fila = comoObjeto(valor);
  if (!fila) return null;
  const id = texto(fila.id);
  const nombre = texto(fila.nombre);
  const whatsapp = texto(fila.whatsapp);
  if (!id || !nombre || !whatsapp) return null;

  return {
    id,
    creadoEn: texto(fila.creado_en),
    nombre,
    whatsapp,
    negocioNombre: texto(fila.negocio_nombre) ?? "Sin nombre",
    rubro: texto(fila.rubro) ?? "otro",
    rubroDetalle: texto(fila.rubro_detalle),
    equipo: texto(fila.equipo) ?? "sola",
    trabajoActual: listaTexto(fila.trabajo_actual),
    origen: texto(fila.origen) ?? "landing",
    estado: estadoDe(fila.estado),
    notas: texto(fila.notas),
    vinculada: texto(fila.user_id) !== null,
  };
}

/** Solicitudes de acceso más recientes (sólo superadmin). */
export async function listarSolicitudesAcceso(
  limite = 100,
): Promise<ResultadoSolicitudesAdmin> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return {
      ok: false,
      solicitudes: [],
      motivo: "sin_config",
      error: "Supabase no configurado.",
    };
  }

  try {
    const { data, error } = await cliente.rpc("admin_solicitudes_acceso", {
      p_limit: Math.max(1, Math.min(Math.trunc(limite), 500)),
    });

    if (error) {
      return {
        ok: false,
        solicitudes: [],
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: error.message,
      };
    }

    // La RPC devuelve `setof public.solicitudes_acceso`: un array de filas.
    const filas = Array.isArray(data) ? data : [];
    return {
      ok: true,
      solicitudes: filas
        .map((fila) => parseSolicitud(fila))
        .filter((fila): fila is SolicitudAccesoAdmin => fila !== null),
    };
  } catch (fallo) {
    return {
      ok: false,
      solicitudes: [],
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Fase 84: estado y notas internas                                           */
/* -------------------------------------------------------------------------- */

export interface CambiosSolicitud {
  estado?: EstadoSolicitud;
  /** `undefined` = no tocar; `""` o `null` = borrar. */
  notas?: string | null;
}

export type ResultadoActualizarSolicitud =
  | { ok: true; estado: EstadoSolicitud; notas: string | null }
  | { ok: false; motivo?: "sin_config" | "sin_sql" | "error"; error: string };

function mensajeMotivo(motivo: string | null): string {
  switch (motivo) {
    case "id":
    case "no_existe":
      return "La solicitud ya no existe.";
    case "estado":
      return "Ese estado no es válido.";
    case "notas":
      return `Las notas no pueden superar los ${500} caracteres.`;
    default:
      return "No pudimos guardar el cambio.";
  }
}

/**
 * Cambia estado y/o notas de una solicitud (sólo superadmin).
 *
 * Una sola escritura por acción. Devuelve el estado/notas efectivos para que
 * la UI confirme el cambio optimista sin volver a listar.
 */
export async function actualizarSolicitudAcceso(
  id: string,
  cambios: CambiosSolicitud,
): Promise<ResultadoActualizarSolicitud> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return {
      ok: false,
      motivo: "sin_config",
      error: "Supabase no configurado.",
    };
  }

  const solicitudId = String(id ?? "").trim();
  if (!solicitudId) {
    return { ok: false, motivo: "error", error: "Falta el id de la solicitud." };
  }

  try {
    // `undefined` conserva las notas; `""`/`null` las borra. Por eso vacío se
    // manda como cadena vacía y no como NULL (la RPC interpreta NULL = no tocar).
    const pNotas =
      cambios.notas === undefined
        ? null
        : (normalizarNotas(cambios.notas) ?? "");

    const { data, error } = await cliente.rpc("actualizar_solicitud_acceso", {
      p_id: solicitudId,
      p_estado: cambios.estado ?? null,
      p_notas: pNotas,
    });

    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: esFuncionInexistente(error)
          ? "Falta aplicar la migración de la Fase 84 en la base."
          : error.message,
      };
    }

    const cuerpo =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : null;

    if (!cuerpo || cuerpo.ok !== true) {
      const motivo = cuerpo ? texto(cuerpo.motivo) : null;
      return {
        ok: false,
        motivo: "error",
        error: mensajeMotivo(motivo),
      };
    }

    return {
      ok: true,
      estado: estadoDe(cuerpo.estado),
      notas: texto(cuerpo.notas),
    };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}
