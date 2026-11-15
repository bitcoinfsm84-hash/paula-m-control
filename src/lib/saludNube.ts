import { getSupabaseClient } from "@/lib/supabase/client";

export interface SaludNegocio {
  negocioId: string;
  ultimaActividad: string | null;
}

export interface ResultadoSaludNegocios {
  ok: boolean;
  negocios: SaludNegocio[];
  error?: string;
  motivo?: "sin_sql" | "no_superadmin" | "error";
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

/** Última actividad por negocio para el semáforo del panel. */
export async function listarSaludNegocios(): Promise<ResultadoSaludNegocios> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, negocios: [], motivo: "sin_sql", error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("admin_negocios_salud");
    if (error) {
      return {
        ok: false,
        negocios: [],
        motivo:
          error.code === "42883" || error.code === "PGRST202"
            ? "sin_sql"
            : "error",
        error: error.message,
      };
    }

    const cuerpo =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : null;
    const filas = Array.isArray(cuerpo?.negocios) ? cuerpo.negocios : [];
    const negocios = filas
      .map((fila): SaludNegocio | null => {
        if (typeof fila !== "object" || fila === null) return null;
        const registro = fila as Record<string, unknown>;
        const negocioId = texto(registro.negocio_id);
        if (!negocioId) return null;
        return {
          negocioId,
          ultimaActividad: texto(registro.ultima_actividad),
        };
      })
      .filter((fila): fila is SaludNegocio => fila !== null);

    return { ok: true, negocios };
  } catch (error) {
    return {
      ok: false,
      negocios: [],
      motivo: "error",
      error: error instanceof Error ? error.message : "Error al leer salud.",
    };
  }
}
