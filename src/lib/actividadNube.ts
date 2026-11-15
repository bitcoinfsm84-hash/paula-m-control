import { getSupabaseClient } from "@/lib/supabase/client";

export type TipoActividad = "negocio" | "billetera" | "venta";

export interface EventoActividad {
  id: string;
  tipo: TipoActividad;
  titulo: string;
  detalle: string;
  monto: number | null;
  fecha: string | null;
}

export interface ResultadoActividad {
  ok: boolean;
  eventos: EventoActividad[];
  error?: string;
  motivo?: "sin_sql" | "sin_sesion" | "no_superadmin" | "error";
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function tipo(valor: unknown): TipoActividad {
  if (valor === "negocio" || valor === "billetera" || valor === "venta") {
    return valor;
  }
  return "negocio";
}

function parseEvento(valor: unknown): EventoActividad | null {
  if (typeof valor !== "object" || valor === null) return null;
  const fila = valor as Record<string, unknown>;
  const id = texto(fila.id);
  if (!id) return null;
  return {
    id,
    tipo: tipo(fila.tipo),
    titulo: texto(fila.titulo) ?? "Evento",
    detalle: texto(fila.detalle) ?? "",
    monto: numero(fila.monto),
    fecha: texto(fila.fecha),
  };
}

/** Últimos eventos para el feed del overview. */
export async function listarActividadReciente(
  limite = 6,
): Promise<ResultadoActividad> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return {
      ok: false,
      eventos: [],
      motivo: "sin_sql",
      error: "Supabase no configurado.",
    };
  }

  try {
    const { data, error } = await cliente.rpc("admin_actividad_reciente", {
      p_limit: limite,
    });

    if (error) {
      return {
        ok: false,
        eventos: [],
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
    const eventos = Array.isArray(cuerpo?.eventos)
      ? cuerpo.eventos
          .map(parseEvento)
          .filter((evento): evento is EventoActividad => evento !== null)
      : [];

    return { ok: true, eventos };
  } catch (error) {
    return {
      ok: false,
      eventos: [],
      motivo: "error",
      error: error instanceof Error ? error.message : "Error al leer actividad.",
    };
  }
}
