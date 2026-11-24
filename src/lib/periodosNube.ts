"use client";

import { getSupabaseClient } from "@/lib/supabase/client";

/**
 * Precios por plazo del panel de Superadmin (Fase 78).
 *
 * Lee y escribe por RPC; si el SQL no está aplicado devuelve `sinSql` y la UI
 * muestra el fallback de `planesComerciales` sin romper el resto de Ingresos.
 */

export interface PeriodosPlanAdmin {
  planId: string;
  nombre: string;
  precioBase?: number;
  precios: Record<string, number>;
  descuentos?: Record<string, number>;
  actualizado_en?: string;
}

export interface ResultadoPeriodos {
  ok: boolean;
  planes: PeriodosPlanAdmin[];
  sinSql?: boolean;
  error?: string;
}

function esFaltaSql(mensaje: string): boolean {
  return /PGRST202|does not exist|schema cache|could not find the function|precios_periodos/i.test(
    mensaje,
  );
}

function normalizarPrecios(valor: unknown): Record<string, number> {
  const salida: Record<string, number> = {};
  if (!valor || typeof valor !== "object") return salida;

  for (const [clave, crudo] of Object.entries(valor as Record<string, unknown>)) {
    const numero = Number(crudo);
    if (Number.isFinite(numero) && numero > 0) salida[clave] = numero;
  }
  return salida;
}

function normalizarDescuentos(valor: unknown): Record<string, number> {
  const salida: Record<string, number> = {};
  if (!valor || typeof valor !== "object") return salida;

  for (const [clave, crudo] of Object.entries(valor as Record<string, unknown>)) {
    const numero = Number(crudo);
    if (Number.isFinite(numero) && numero >= 0 && numero <= 100) {
      salida[clave] = numero;
    }
  }
  return salida;
}

export async function listarPeriodosAdmin(): Promise<ResultadoPeriodos> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, planes: [], error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("planes_periodos_admin");
    if (error) {
      return {
        ok: false,
        planes: [],
        sinSql: esFaltaSql(error.message),
        error: error.message,
      };
    }

    const filas = Array.isArray(data) ? data : [];
    const planes: PeriodosPlanAdmin[] = [];
    for (const fila of filas as Array<Record<string, unknown>>) {
      const planId = String(fila.plan_id ?? "").trim();
      const nombre = String(fila.nombre ?? "").trim();
      if (!planId || !nombre) continue;
      planes.push({
        planId,
        nombre,
        precios: normalizarPrecios(fila.precios),
      });
    }

    return { ok: true, planes };
  } catch {
    return { ok: false, planes: [], error: "No pudimos leer los precios." };
  }
}

export async function guardarPeriodosPlan(
  planId: string,
  precios: Record<string, number>,
): Promise<{ ok: boolean; sinSql?: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { error } = await cliente.rpc("guardar_plan_periodos", {
      p_plan_id: planId,
      p_precios: precios,
    });
    if (error) {
      return {
        ok: false,
        sinSql: esFaltaSql(error.message),
        error: "No pudimos guardar los precios por plazo.",
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "No pudimos guardar los precios por plazo." };
  }
}

/** Lectura v2: base mensual + descuentos + totales. */
export async function listarPeriodosAdminV2(): Promise<ResultadoPeriodos> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, planes: [], error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("planes_periodos_admin_v2");
    if (error) {
      return {
        ok: false,
        planes: [],
        sinSql: esFaltaSql(error.message),
        error: error.message,
      };
    }

    const filas = Array.isArray(data) ? data : [];
    const planes: PeriodosPlanAdmin[] = [];
    for (const fila of filas as Array<Record<string, unknown>>) {
      const planId = String(fila.plan_id ?? "").trim();
      const nombre = String(fila.nombre ?? "").trim();
      if (!planId || !nombre) continue;
      const precioBase = Number(fila.precio_base);
      planes.push({
        planId,
        nombre,
        precioBase:
          Number.isFinite(precioBase) && precioBase > 0
            ? Math.round(precioBase)
            : undefined,
        precios: normalizarPrecios(fila.precios),
        descuentos: normalizarDescuentos(fila.descuentos),
      });
    }

    return { ok: true, planes };
  } catch {
    return { ok: false, planes: [], error: "No pudimos leer los precios." };
  }
}

/** Guardado v2: actualiza base, porcentajes y totales en una sola RPC. */
export async function guardarPeriodosPlanV2(
  planId: string,
  precioBase: number,
  descuentos: Record<string, number>,
  precios: Record<string, number>,
): Promise<{ ok: boolean; sinSql?: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { error } = await cliente.rpc("guardar_plan_periodos_v2", {
      p_plan_id: planId,
      p_precio_base: precioBase,
      p_descuentos: descuentos,
      p_precios: precios,
    });
    if (error) {
      return {
        ok: false,
        sinSql: esFaltaSql(error.message),
        error: "No pudimos guardar los precios y descuentos.",
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "No pudimos guardar los precios y descuentos." };
  }
}
