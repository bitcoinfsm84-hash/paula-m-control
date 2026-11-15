import { getSupabaseClient } from "@/lib/supabase/client";

export interface SolicitudSoporte {
  id: string;
  motivo: string;
  estado: "pendiente" | "aprobado" | "rechazado";
  tipoAcceso: "lectura" | "escritura" | null;
  creadoEn: string;
  expiraEn: string | null;
}

export interface CodigoSoporte {
  solicitudId: string;
  codigo: string;
  tipoAcceso: "lectura" | "escritura";
  expiraEn: string;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return typeof valor === "object" && valor !== null
    ? (valor as Record<string, unknown>)
    : null;
}

export async function crearSolicitudSoportePorUsuario(
  targetUserId: string,
  motivo: string,
): Promise<{ ok: boolean; solicitudId?: string; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc(
      "crear_solicitud_soporte_por_usuario",
      { p_target_user_id: targetUserId, p_motivo: motivo.trim() },
    );
    if (error) {
      return {
        ok: false,
        error:
          error.code === "42883"
            ? "Aplicá la Fase 25 en Supabase para habilitar el consentimiento."
            : error.message,
      };
    }
    const fila = objeto(data);
    if (!fila || fila.ok === false) {
      return { ok: false, error: texto(fila?.motivo) ?? "No se pudo crear la solicitud." };
    }
    const id = texto(fila.solicitud_id);
    return id ? { ok: true, solicitudId: id } : { ok: false, error: "Sin ID de solicitud." };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error al crear la solicitud.",
    };
  }
}

function parseSolicitud(valor: unknown): SolicitudSoporte | null {
  const fila = objeto(valor);
  const id = texto(fila?.id);
  const motivo = texto(fila?.motivo);
  if (!id || !motivo) return null;
  const tipo = texto(fila?.tipo_acceso);
  return {
    id,
    motivo,
    estado: (texto(fila?.estado) as SolicitudSoporte["estado"]) ?? "pendiente",
    tipoAcceso:
      tipo === "lectura" || tipo === "escritura" ? tipo : null,
    creadoEn: texto(fila?.creado_en) ?? "",
    expiraEn: texto(fila?.expira_en),
  };
}

export async function listarSolicitudesSoporte(): Promise<{
  ok: boolean;
  solicitudes: SolicitudSoporte[];
  error?: string;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, solicitudes: [], error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("mis_solicitudes_soporte");
    if (error) {
      return {
        ok: false,
        solicitudes: [],
        error:
          error.code === "42883"
            ? "Aplicá la Fase 25 para habilitar el consentimiento."
            : error.message,
      };
    }
    const fila = objeto(data);
    const lista = Array.isArray(fila?.solicitudes) ? fila.solicitudes : [];
    return {
      ok: true,
      solicitudes: lista
        .map(parseSolicitud)
        .filter((solicitud): solicitud is SolicitudSoporte => solicitud !== null),
    };
  } catch (error) {
    return {
      ok: false,
      solicitudes: [],
      error: error instanceof Error ? error.message : "Error al leer solicitudes.",
    };
  }
}

export async function generarCodigoSoporte(
  solicitudId: string,
  tipoAcceso: "lectura" | "escritura",
): Promise<{ ok: boolean; codigo?: CodigoSoporte; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("generar_codigo_soporte", {
      p_solicitud_id: solicitudId,
      p_tipo_acceso: tipoAcceso,
    });
    if (error) return { ok: false, error: error.message };
    const fila = objeto(data);
    if (!fila || fila.ok === false) {
      const motivo = texto(fila?.motivo);
      return {
        ok: false,
        error:
          motivo === "ya_procesada"
            ? "Esa solicitud ya fue procesada."
            : motivo === "no_autorizado"
              ? "Solo la dueña puede generar el código."
              : "No se pudo generar el código.",
      };
    }
    const codigo = texto(fila.codigo_6_digitos);
    const expira = texto(fila.expira_en);
    if (!codigo || !expira) return { ok: false, error: "Respuesta incompleta." };
    return {
      ok: true,
      codigo: {
        solicitudId,
        codigo,
        tipoAcceso,
        expiraEn: expira,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error al generar el código.",
    };
  }
}
