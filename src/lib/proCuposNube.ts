import { getSupabaseClient } from "@/lib/supabase/client";
import { validarPagoPro } from "@/lib/proCupos";
import { parseResumenPro, type ResumenPro } from "@/lib/resumenPro";

/**
 * Capa Supabase del panel de cobros Pro (Tramo 2D).
 *
 * - `admin_suscripciones_resumen()`: 4 bloques + una fila por negocio.
 * - `contratar_plan_pro(...)`: alta/renovación con pago manual.
 * - `admin_reembolsar_primer_mes(...)`: garantía de 20 días.
 * - `admin_cancelar_suscripcion(...)`: baja conservando el período visible.
 *
 * La autorización real es la RPC (superadmin). Acá solo se traducen errores y
 * se parsean respuestas; nunca se lanza.
 */

export interface ResultadoResumenPro {
  ok: boolean;
  resumen?: ResumenPro;
  motivo?: "sin_sql" | "no_superadmin" | "error";
  error?: string;
}

export interface ResultadoPagoPro {
  ok: boolean;
  motivo?: string;
  error?: string;
  cupoNumero?: number | null;
  tramo?: number | null;
  fechaVisibleHasta?: string | null;
  fechaVencimiento?: string | null;
  pagoId?: string | null;
  monto?: number | null;
}

export interface ResultadoAccionPro {
  ok: boolean;
  motivo?: string;
  error?: string;
  accesoHasta?: string | null;
  montoReembolsado?: number | null;
}

export interface RegistrarPagoProInput {
  negocioId: string;
  dias: number;
  monto: number;
  alias?: string | null;
  comprobanteUrl?: string | null;
  referencia?: string | null;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function esNegocioValido(valor: string | null | undefined): boolean {
  return UUID.test(String(valor ?? "").trim());
}

function comoObjeto(valor: unknown): Record<string, unknown> | null {
  if (Array.isArray(valor)) return comoObjeto(valor[0]);
  if (typeof valor === "object" && valor !== null) {
    return valor as Record<string, unknown>;
  }
  return null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function esFuncionInexistente(error: {
  code?: string | null;
  message?: string | null;
} | null | undefined): boolean {
  if (!error) return false;
  const codigo = (error.code ?? "").toUpperCase();
  const mensaje = (error.message ?? "").toLowerCase();
  return (
    codigo === "PGRST202" ||
    codigo === "42883" ||
    codigo === "42P01" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

/** Lee los 4 bloques y la lista de negocios. Solo superadmin. */
export async function consultarResumenPro(): Promise<ResultadoResumenPro> {
  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, motivo: "sin_sql", error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("admin_suscripciones_resumen");

    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: error.message,
      };
    }

    const cuerpo = comoObjeto(data);
    if (!cuerpo) {
      return { ok: false, motivo: "error", error: "Respuesta inesperada." };
    }
    if (cuerpo.ok === false) {
      const motivo = texto(cuerpo.motivo);
      return {
        ok: false,
        motivo: motivo === "no_superadmin" ? "no_superadmin" : "error",
        error: motivo ?? "No pudimos leer los cobros Pro.",
      };
    }

    const resumen = parseResumenPro(cuerpo);
    if (!resumen) {
      return { ok: false, motivo: "error", error: "Respuesta inesperada." };
    }

    return { ok: true, resumen };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}

/** Alta o renovación Pro con pago manual confirmado. */
export async function registrarPagoPro(
  input: RegistrarPagoProInput,
): Promise<ResultadoPagoPro> {
  if (!esNegocioValido(input.negocioId)) {
    return { ok: false, motivo: "no_existe", error: "Negocio inválido." };
  }

  const errorDatos = validarPagoPro(input.dias, input.monto);
  if (errorDatos) {
    return { ok: false, motivo: errorDatos, error: errorDatos };
  }

  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, motivo: "sin_sql", error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("contratar_plan_pro", {
      p_negocio_id: input.negocioId,
      p_dias: input.dias,
      p_monto: input.monto,
      p_alias: texto(input.alias),
      p_comprobante_url: texto(input.comprobanteUrl),
      p_referencia: texto(input.referencia),
    });

    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: error.message,
      };
    }

    const cuerpo = comoObjeto(data);
    if (!cuerpo) {
      return { ok: false, motivo: "error", error: "Respuesta inesperada." };
    }
    if (cuerpo.ok === false) {
      return {
        ok: false,
        motivo: texto(cuerpo.motivo) ?? "error",
        error: texto(cuerpo.detalle) ?? undefined,
      };
    }

    return {
      ok: true,
      cupoNumero: numero(cuerpo.cupo_numero),
      tramo: numero(cuerpo.tramo),
      fechaVisibleHasta: texto(cuerpo.fecha_visible_hasta),
      fechaVencimiento: texto(cuerpo.fecha_vencimiento),
      pagoId: texto(cuerpo.pago_id),
      monto: numero(cuerpo.monto_ars),
    };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}

/** Baja sin permanencia: conserva el acceso hasta el fin del período visible. */
export async function cancelarPro(
  negocioId: string,
  motivo: string,
): Promise<ResultadoAccionPro> {
  if (!esNegocioValido(negocioId)) {
    return { ok: false, motivo: "no_existe", error: "Negocio inválido." };
  }

  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, motivo: "sin_sql", error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("admin_cancelar_suscripcion", {
      p_negocio_id: negocioId,
      p_motivo: texto(motivo),
    });

    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: error.message,
      };
    }

    const cuerpo = comoObjeto(data);
    if (!cuerpo) {
      return { ok: false, motivo: "error", error: "Respuesta inesperada." };
    }
    if (cuerpo.ok === false) {
      return {
        ok: false,
        motivo: texto(cuerpo.motivo) ?? "error",
        error: texto(cuerpo.detalle) ?? undefined,
      };
    }

    return { ok: true, accesoHasta: texto(cuerpo.acceso_hasta) };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}

/** Reembolso de garantía: un mes prorrateado y baja inmediata. */
export async function reembolsarPro(
  negocioId: string,
  motivo: string,
  comprobanteUrl?: string | null,
): Promise<ResultadoAccionPro> {
  if (!esNegocioValido(negocioId)) {
    return { ok: false, motivo: "no_existe", error: "Negocio inválido." };
  }

  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, motivo: "sin_sql", error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("admin_reembolsar_primer_mes", {
      p_negocio_id: negocioId,
      p_motivo: texto(motivo),
      p_comprobante_url: texto(comprobanteUrl),
    });

    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: error.message,
      };
    }

    const cuerpo = comoObjeto(data);
    if (!cuerpo) {
      return { ok: false, motivo: "error", error: "Respuesta inesperada." };
    }
    if (cuerpo.ok === false) {
      return {
        ok: false,
        motivo: texto(cuerpo.motivo) ?? "error",
        error: texto(cuerpo.detalle) ?? undefined,
      };
    }

    return {
      ok: true,
      montoReembolsado: numero(cuerpo.monto_reembolsado),
    };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error inesperado.",
    };
  }
}
