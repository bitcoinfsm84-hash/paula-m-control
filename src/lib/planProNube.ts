/**
 * Lectura del Plan Pro del negocio activo (Fase 2, Tramo 2A).
 *
 * Lee directo la fila de `suscripciones` que la RLS de miembro ya permite ver.
 * No crea ni modifica datos: solo convierte la fila en `PlanProDatos` con el
 * parser tolerante de `planProDatos.ts`.
 *
 * Si la base todavía no tiene las columnas de F111/F112 (42703 / PGRST204),
 * devuelve `sin_sql` para que la UI muestre solo lo que ya conoce.
 *
 * Nunca lanza: devuelve un resultado tipado.
 */

import { getSupabaseClient } from "@/lib/supabase/client";
import {
  parsePlanPro,
  type PlanProDatos,
} from "@/lib/planProDatos";

export type MotivoPlanProNube =
  | "sin_sql"
  | "sin_sesion"
  | "sin_suscripcion"
  | "no_existe"
  | "error";

export interface ResultadoPlanProNube {
  ok: boolean;
  datos?: PlanProDatos;
  motivo?: MotivoPlanProNube;
  error?: string;
}

/** Alias de compatibilidad con el hook/UI del Tramo 2B. */
export type ResultadoPlanPro = ResultadoPlanProNube;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Campos leídos de `suscripciones` + slug del negocio. */
const CAMPOS =
  "negocio_id, fecha_inicio, cupo_numero, tramo, precio_pactado_ars, " +
  "precio_pactado_hasta, precio_origen, garantia_hasta, garantia_estado, " +
  "cancelado_en, fecha_visible_hasta, fecha_vencimiento, es_lifetime, " +
  "negocios(slug)";

/** Códigos con los que PostgREST/Postgres avisan que faltan columnas. */
export function esFaltaSqlPlanPro(error: {
  code?: string | null;
  message?: string | null;
  details?: string | null;
}): boolean {
  const codigo = (error.code ?? "").toString();
  const mensaje = `${error.message ?? ""} ${error.details ?? ""}`.toLowerCase();
  return (
    codigo === "42703" ||
    codigo === "PGRST204" ||
    mensaje.includes("does not exist") ||
    mensaje.includes("could not find") ||
    mensaje.includes("schema cache")
  );
}

/**
 * Estado Pro del negocio indicado.
 *
 * @param negocioId id del negocio activo (el que ya tiene `useAcceso`).
 * @param ahora fecha inyectable para tests de garantía/estado de cobro.
 */
export async function consultarPlanProActual(
  negocioId: string | null | undefined,
  ahora: Date = new Date(),
): Promise<ResultadoPlanProNube> {
  const id = String(negocioId ?? "").trim();
  if (!UUID.test(id)) {
    return { ok: false, motivo: "no_existe" };
  }

  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, motivo: "sin_sql", error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente
      .from("suscripciones")
      .select(CAMPOS)
      .eq("negocio_id", id)
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        motivo: esFaltaSqlPlanPro(error) ? "sin_sql" : "error",
        error: error.message,
      };
    }

    if (!data) {
      return { ok: false, motivo: "sin_suscripcion" };
    }

    const datos = parsePlanPro(data, ahora);
    if (!datos) {
      return {
        ok: false,
        motivo: "error",
        error: "La suscripción no tiene un negocio identificable.",
      };
    }

    return { ok: true, datos };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}

/** Alias de compatibilidad con el hook/UI del Tramo 2B. */
export const consultarPlanPro = consultarPlanProActual;
