import { getSupabaseClient } from "@/lib/supabase/client";

export interface AccesoAuditoria {
  id: number;
  creadoEn: string;
  accion: "impersonacion_inicio" | "impersonacion_fin" | "soporte_ver_cuenta" | string;
  actorEmail: string | null;
}

export interface ResultadoAccesos {
  ok: boolean;
  eventos: AccesoAuditoria[];
  error?: string;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

/** Lee sólo los accesos de soporte/impersonación dirigidos a la cuenta actual. */
export async function listarMisAccesos(): Promise<ResultadoAccesos> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, eventos: [], error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("mi_registro_accesos", {
      p_limit: 50,
    });
    if (error) {
      return {
        ok: false,
        eventos: [],
        error:
          error.code === "42883" || error.code === "PGRST202"
            ? "Aplicá la Fase 23 para habilitar el registro."
            : error.message,
      };
    }

    const cuerpo =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : null;
    const filas = Array.isArray(cuerpo?.eventos) ? cuerpo.eventos : [];
    const eventos = filas
      .map((fila): AccesoAuditoria | null => {
        if (typeof fila !== "object" || fila === null) return null;
        const registro = fila as Record<string, unknown>;
        const id = Number(registro.id);
        if (!Number.isFinite(id)) return null;
        return {
          id,
          creadoEn: texto(registro.creado_en) ?? "",
          accion: texto(registro.accion) ?? "acceso",
          actorEmail: texto(registro.actor_email),
        };
      })
      .filter((fila): fila is AccesoAuditoria => fila !== null);

    return { ok: true, eventos };
  } catch (error) {
    return {
      ok: false,
      eventos: [],
      error: error instanceof Error ? error.message : "Error al leer accesos.",
    };
  }
}
