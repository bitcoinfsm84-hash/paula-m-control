"use client";

import { getSupabaseClient } from "@/lib/supabase/client";

/**
 * Precios por plazo del panel de Superadmin (Fase 78).
 *
 * Lee y escribe por RPC; si el SQL no está aplicado devuelve `sinSql` y la UI
 * muestra el fallback de `planesComerciales` sin romper el resto de Ingresos.
 */

export interface PeriodoCatalogo {
  dias: number;
  activo: boolean;
  orden: number;
}

export interface PeriodosPlanAdmin {
  planId: string;
  nombre: string;
  precioBase?: number;
  /** Fase 91: USD comercial guardado (15/30/60), o `null` si falta. */
  precioBaseUsd?: number | null;
  precios: Record<string, number>;
  descuentos?: Record<string, number>;
  actualizadoEn?: string;
  /** Plan activo o pausado (Fase 89). */
  activo?: boolean;
  /** Catálogo global de plazos (Fase 89), igual para todos los planes. */
  plazos?: PeriodoCatalogo[];
}

export interface ResultadoPeriodos {
  ok: boolean;
  planes: PeriodosPlanAdmin[];
  sinSql?: boolean;
  /** Fase 89: la base no informó el catálogo de plazos. */
  faltanPlazos?: boolean;
  error?: string;
}

function esFaltaSql(mensaje: string): boolean {
  return /PGRST202|does not exist|schema cache|could not find the function|precios_periodos|planes_plazos|admin_(set|agregar|editar|eliminar)_plazo/i.test(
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

function normalizarPlazos(valor: unknown): PeriodoCatalogo[] {
  if (!Array.isArray(valor)) return [];
  const vistos = new Set<number>();
  const salida: PeriodoCatalogo[] = [];

  for (const crudo of valor) {
    if (typeof crudo !== "object" || crudo === null) continue;
    const fila = crudo as Record<string, unknown>;
    const dias = Number(fila.dias);
    if (!Number.isFinite(dias) || dias < 7 || dias > 730) continue;
    if (vistos.has(Math.trunc(dias))) continue;
    vistos.add(Math.trunc(dias));
    salida.push({
      dias: Math.trunc(dias),
      activo: fila.activo !== false,
      orden: Number.isFinite(Number(fila.orden)) ? Number(fila.orden) : 0,
    });
  }

  return salida.sort((a, b) => a.orden - b.orden || a.dias - b.dias);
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
      const precioBaseUsdCrudo = Number(fila.precio_usd_base);
      planes.push({
        planId,
        nombre,
        precioBase:
          Number.isFinite(precioBase) && precioBase > 0
            ? Math.round(precioBase)
            : undefined,
        precioBaseUsd:
          Number.isFinite(precioBaseUsdCrudo) && precioBaseUsdCrudo > 0
            ? Math.round(precioBaseUsdCrudo * 100) / 100
            : null,
        precios: normalizarPrecios(fila.precios),
        descuentos: normalizarDescuentos(fila.descuentos),
        actualizadoEn:
          typeof fila.actualizado_en === "string" && fila.actualizado_en
            ? fila.actualizado_en
            : undefined,
        activo: fila.activo !== false,
        plazos: normalizarPlazos(fila.plazos),
      });
    }

    const faltanPlazos =
      planes.length > 0 &&
      planes.every((plan) => !plan.plazos || plan.plazos.length === 0);

    return { ok: true, planes, faltanPlazos };
  } catch {
    return { ok: false, planes: [], error: "No pudimos leer los precios." };
  }
}

/** Traduce el error de la RPC de guardado a un mensaje accionable. */
function mensajeErrorGuardado(mensaje: string | null | undefined): string {
  const texto = String(mensaje ?? "").toLowerCase();
  if (texto.includes("plazo_invalido")) {
    return "Hay un plazo que ya no existe en el catálogo. Recargá la página y volvé a intentar.";
  }
  if (texto.includes("faltan_plazos")) {
    return "Faltan precios de algún plazo activo. Recargá la página, revisá las filas y guardá de nuevo.";
  }
  if (texto.includes("no_autorizado")) {
    return "Solo el superadmin puede guardar los precios de los planes.";
  }
  if (texto.includes("precio_base_invalido")) {
    return "El precio base mensual no es válido.";
  }
  if (texto.includes("descuento_invalido")) {
    return "Algún descuento está fuera del rango 0–100%.";
  }
  if (texto.includes("precio_invalido")) {
    return "Algún total por plazo tiene que ser mayor a 0.";
  }
  if (texto.includes("plan_invalido")) {
    return "El plan ya no existe. Recargá la lista.";
  }
  if (texto.includes("matriz_invalida")) {
    return "Los datos de la matriz no tienen el formato esperado.";
  }
  return "No pudimos guardar los precios y descuentos. Probá de nuevo.";
}

/** Guardado v2: actualiza base, porcentajes y totales en una sola RPC. */
export async function guardarPeriodosPlanV2(
  planId: string,
  precioBase: number,
  descuentos: Record<string, number>,
  precios: Record<string, number>,
  precioBaseUsd?: number | null,
): Promise<{ ok: boolean; sinSql?: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { error } = await cliente.rpc("guardar_plan_periodos_v2", {
      p_plan_id: planId,
      p_precio_base: precioBase,
      p_descuentos: descuentos,
      p_precios: precios,
      p_precio_base_usd: precioBaseUsd ?? null,
    });
    if (error) {
      return {
        ok: false,
        sinSql: esFaltaSql(error.message),
        error: mensajeErrorGuardado(error.message),
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "No pudimos guardar los precios y descuentos.",
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Fase 89: catálogo de plazos                                                */
/* -------------------------------------------------------------------------- */

export type MotivoPlazo =
  | "no_superadmin"
  | "dias"
  | "no_existe"
  | "existe"
  | "base"
  | "ultimo"
  | "sin_sql"
  | "error";

export interface ResultadoPlazo {
  ok: boolean;
  motivo?: MotivoPlazo;
  error?: string;
}

function motivoPlazo(valor: unknown): MotivoPlazo {
  switch (valor) {
    case "no_superadmin":
    case "dias":
    case "no_existe":
    case "existe":
    case "base":
    case "ultimo":
      return valor;
    default:
      return "error";
  }
}

async function rpcPlazo(
  nombre: string,
  parametros: Record<string, unknown>,
): Promise<ResultadoPlazo> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, motivo: "sin_sql", error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc(nombre, parametros);
    if (error) {
      return {
        ok: false,
        motivo: esFaltaSql(error.message) ? "sin_sql" : "error",
        error: error.message,
      };
    }

    const cuerpo =
      typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)
        : {};
    if (cuerpo.ok === false) {
      return { ok: false, motivo: motivoPlazo(cuerpo.motivo) };
    }
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}

export function setPlazoActivo(dias: number, activo: boolean): Promise<ResultadoPlazo> {
  return rpcPlazo("admin_set_plazo", { p_dias: dias, p_activo: activo });
}

export function agregarPlazo(dias: number): Promise<ResultadoPlazo> {
  return rpcPlazo("admin_agregar_plazo", { p_dias: dias });
}

export function editarPlazo(diasViejo: number, diasNuevo: number): Promise<ResultadoPlazo> {
  return rpcPlazo("admin_editar_plazo", {
    p_dias_viejo: diasViejo,
    p_dias_nuevo: diasNuevo,
  });
}

export function eliminarPlazo(dias: number): Promise<ResultadoPlazo> {
  return rpcPlazo("admin_eliminar_plazo", { p_dias: dias });
}
