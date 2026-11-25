"use client";

import { getSupabaseClient } from "@/lib/supabase/client";
import {
  novedadesVacias,
  parseNovedades,
  type NovedadesSuperadmin,
} from "./novedadesSuperadmin";

/**
 * RPC `admin_novedades` (Fase 88): una sola consulta con contadores y los
 * últimos 5 eventos. Sin realtime ni polling; el hook la cachea 5 min.
 */

export interface ResultadoNovedades {
  ok: boolean;
  novedades: NovedadesSuperadmin;
  motivo?: "sin_sql" | "no_superadmin" | "sin_sesion" | "error";
  error?: string;
}

export async function obtenerNovedadesSuperadmin(
  dias = 7,
): Promise<ResultadoNovedades> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return {
      ok: false,
      novedades: novedadesVacias(dias),
      motivo: "sin_sql",
      error: "Supabase no configurado.",
    };
  }

  try {
    const { data, error } = await cliente.rpc("admin_novedades", {
      p_dias: Math.max(1, Math.min(Math.trunc(dias), 365)),
    });

    if (error) {
      const sinSql =
        error.code === "42883" ||
        error.code === "PGRST202" ||
        String(error.message ?? "").toLowerCase().includes("does not exist");
      return {
        ok: false,
        novedades: novedadesVacias(dias),
        motivo: sinSql ? "sin_sql" : "error",
        error: error.message,
      };
    }

    const novedades = parseNovedades(data);
    if (!novedades) {
      const cuerpo =
        typeof data === "object" && data !== null
          ? (data as Record<string, unknown>)
          : {};
      return {
        ok: false,
        novedades: novedadesVacias(dias),
        motivo: cuerpo.motivo === "no_superadmin" ? "no_superadmin" : "error",
        error: "No pudimos leer las novedades.",
      };
    }

    return { ok: true, novedades };
  } catch (fallo) {
    return {
      ok: false,
      novedades: novedadesVacias(dias),
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}
