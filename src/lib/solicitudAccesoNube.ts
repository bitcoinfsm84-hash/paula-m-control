import { getSupabaseClient } from "@/lib/supabase/client";
import {
  idSolicitudPendiente,
  leerBorrador,
  limpiarBorrador,
  normalizarSolicitud,
  type DatosSolicitud,
} from "./solicitudAcceso";

/**
 * Puente con Supabase para la solicitud de acceso (Fase 75).
 *
 * La tabla vive detrás de una RPC `security definer`; si la migración todavía
 * no está aplicada, el flujo **no se rompe**: se guarda el borrador local y el
 * registro continúa. Cuando se aplique la Fase 75, los leads empiezan a llegar
 * sin tocar la UI.
 *
 * Módulo separado de `solicitudAcceso.ts` para que el validador puro se pueda
 * testear con `node --test` sin arrastrar Supabase.
 */

export interface ResultadoSolicitudNube {
  ok: boolean;
  id?: string | null;
  duplicado?: boolean;
  /** `sin_sql` | `sin_config` | `rpc` | `red` | motivo devuelto por la RPC. */
  motivo?: string;
  error?: string;
}

/** ¿El error significa que la RPC todavía no existe? */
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

/** Registra la solicitud en la nube (best-effort). Nunca lanza. */
export async function registrarSolicitudNube(
  datos: DatosSolicitud,
): Promise<ResultadoSolicitudNube> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, motivo: "sin_config" };

  const normalizados = normalizarSolicitud(datos);
  const conDetalle =
    normalizados.rubro === "otro" && normalizados.rubroOtro.length > 0;

  try {
    const base = {
      p_nombre: normalizados.nombre,
      p_whatsapp: normalizados.whatsapp,
      p_negocio_nombre: normalizados.negocioNombre,
      p_rubro: normalizados.rubro,
      p_equipo: normalizados.equipo,
      p_trabajo_actual: normalizados.trabajoActual,
      p_origen: "landing",
    };

    let respuesta = await cliente.rpc(
      conDetalle
        ? "registrar_solicitud_acceso_detalle"
        : "registrar_solicitud_acceso",
      conDetalle
        ? { ...base, p_rubro_detalle: normalizados.rubroOtro }
        : base,
    );

    // Si la Fase 79 no está aplicada, guardamos el lead con el rubro "otro"
    // (sin el detalle) en vez de perderlo.
    if (conDetalle && esFuncionInexistente(respuesta.error)) {
      respuesta = await cliente.rpc("registrar_solicitud_acceso", base);
    }

    const { data, error } = respuesta;

    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "rpc",
        error: error.message,
      };
    }

    const cuerpo =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : {};

    if (cuerpo.ok === false) {
      return {
        ok: false,
        motivo:
          typeof cuerpo.motivo === "string" ? cuerpo.motivo : "rechazada",
      };
    }

    return {
      ok: true,
      id: typeof cuerpo.id === "string" ? cuerpo.id : null,
      duplicado: cuerpo.duplicado === true,
    };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "red",
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

/**
 * Ata la solicitud a la cuenta recién creada (marca el lead como convertido).
 * Best-effort: si la Fase 75 no está aplicada, no hace nada.
 */
export async function vincularSolicitudNube(
  solicitudId: string,
): Promise<boolean> {
  const cliente = getSupabaseClient();
  const id = String(solicitudId ?? "").trim();
  if (!cliente || !id) return false;

  try {
    const { data, error } = await cliente.rpc("vincular_solicitud_acceso", {
      p_id: id,
    });
    if (error) return false;
    const cuerpo =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : {};
    return cuerpo.ok !== false;
  } catch {
    return false;
  }
}

/**
 * Vincula el lead del formulario de la landing a la cuenta recién logueada
 * (Fase 88). Best-effort: una vez por dispositivo, sin queries extra.
 */
export async function vincularSolicitudPendiente(): Promise<boolean> {
  const borrador = leerBorrador();
  const id = idSolicitudPendiente(borrador);
  if (!id) return false;

  const ok = await vincularSolicitudNube(id);
  if (ok) limpiarBorrador();
  return ok;
}
