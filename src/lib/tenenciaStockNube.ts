"use client";

import { getSupabaseClient } from "@/lib/supabase/client";
import {
  informeTenenciaVacio,
  parseInformeTenencia,
  type InformeTenencia,
} from "./tenenciaStock";

/**
 * RPCs de tenencia por revendedora (Fase 92).
 *
 * Online: las tablas están cerradas a anon/authenticated y toda la operatoria
 * pasa por funciones `security definer`. El informe se pide una sola vez por
 * apertura (el componente lo cachea 5 min).
 */

export interface ResultadoInformeTenencia {
  ok: boolean;
  informe: InformeTenencia;
  motivo?: "sin_sql" | "no_autorizado" | "sin_negocio" | "sin_sesion" | "error";
  error?: string;
}

export interface ResultadoAccionTenencia {
  ok: boolean;
  motivo?: string;
  error?: string;
  saldo?: number;
  disponible?: number;
  enMano?: number;
}

const MENSAJES: Record<string, string> = {
  sin_sesion: "Se venció la sesión: volvé a iniciar sesión.",
  sin_sql: "Falta aplicar la Fase 92 en Supabase (supabase/sql/fase92-tenencia-revendedoras.sql).",
  no_autorizado: "Sólo la dueña puede administrar la tenencia.",
  no_negocio: "No encontramos el negocio.",
  producto_no_existe: "El producto ya no existe.",
  no_es_revendedora: "Esa persona no es una revendedora activa del negocio.",
  cantidad: "La cantidad tiene que ser mayor a 0.",
  sin_disponible: "No hay stock disponible suficiente para entregar.",
  sin_tenencia: "La revendedora no tiene esa cantidad en mano.",
  sin_negocio_id: "Falta el negocio para consultar la tenencia.",
};

function esFuncionInexistente(error: {
  code?: string | null;
  message?: string | null;
} | null | undefined): boolean {
  if (!error) return false;
  const mensaje = String(error.message ?? "").toLowerCase();
  return (
    error.code === "42883" ||
    error.code === "PGRST202" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

export async function listarTenencia(
  negocioId?: string | null,
): Promise<ResultadoInformeTenencia> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return {
      ok: false,
      informe: informeTenenciaVacio(),
      motivo: "sin_sql",
      error: MENSAJES.sin_sql,
    };
  }

  try {
    const { data, error } = await cliente.rpc("admin_tenencias", {
      p_negocio_id: negocioId?.trim() || null,
    });

    if (error) {
      return {
        ok: false,
        informe: informeTenenciaVacio(),
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: esFuncionInexistente(error)
          ? MENSAJES.sin_sql
          : error.message,
      };
    }

    const informe = parseInformeTenencia(data);
    if (!informe) {
      const cuerpo =
        typeof data === "object" && data !== null
          ? (data as Record<string, unknown>)
          : {};
      const motivo = String(cuerpo.motivo ?? "");
      return {
        ok: false,
        informe: informeTenenciaVacio(),
        motivo: motivo === "no_autorizado" ? "no_autorizado" : "error",
        error:
          MENSAJES[motivo] ?? "No pudimos leer la tenencia del equipo.",
      };
    }

    return { ok: true, informe };
  } catch (fallo) {
    return {
      ok: false,
      informe: informeTenenciaVacio(),
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}

async function accionTenencia(
  rpc: "asignar_tenencia" | "devolver_tenencia",
  entrada: {
    revendedorId: string;
    productoId: string;
    cantidad: number;
    nota?: string | null;
  },
): Promise<ResultadoAccionTenencia> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, motivo: "sin_sql", error: MENSAJES.sin_sql };
  }

  try {
    const { data, error } = await cliente.rpc(rpc, {
      p_revendedor_id: entrada.revendedorId,
      p_producto_id: entrada.productoId,
      p_cantidad: Math.trunc(entrada.cantidad),
      p_nota: entrada.nota?.trim() || null,
    });

    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: esFuncionInexistente(error)
          ? MENSAJES.sin_sql
          : error.message,
      };
    }

    const cuerpo =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : {};
    if (cuerpo.ok === false) {
      const motivo = String(cuerpo.motivo ?? "error");
      return {
        ok: false,
        motivo,
        error: MENSAJES[motivo] ?? "No pudimos guardar el movimiento.",
        disponible: Number.isFinite(Number(cuerpo.disponible))
          ? numero(cuerpo.disponible)
          : undefined,
        enMano: Number.isFinite(Number(cuerpo.en_mano))
          ? numero(cuerpo.en_mano)
          : undefined,
      };
    }

    return {
      ok: true,
      saldo: Number.isFinite(Number(cuerpo.saldo))
        ? numero(cuerpo.saldo)
        : undefined,
    };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}

export function asignarTenencia(entrada: {
  revendedorId: string;
  productoId: string;
  cantidad: number;
  nota?: string | null;
}): Promise<ResultadoAccionTenencia> {
  return accionTenencia("asignar_tenencia", entrada);
}

export function devolverTenencia(entrada: {
  revendedorId: string;
  productoId: string;
  cantidad: number;
  nota?: string | null;
}): Promise<ResultadoAccionTenencia> {
  return accionTenencia("devolver_tenencia", entrada);
}
