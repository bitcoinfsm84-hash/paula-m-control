import { getSupabaseClient } from "@/lib/supabase/client";

export interface CuponCreado {
  codigo: string;
  diasDuracion: number;
  montoSaldo: number;
  usosTotales: number;
  usosRestantes: number;
  planNombre?: string | null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number {
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export async function generarCupon(
  dias: number,
  monto: number,
  usos: number,
  planId?: string | null,
): Promise<{ ok: boolean; cupon?: CuponCreado; error?: string; sinSql?: boolean }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  const conPlan = Boolean(planId);
  try {
    const { data, error } = await cliente.rpc(
      conPlan ? "admin_generar_cupon_plan" : "admin_generar_cupon",
      conPlan
        ? { p_dias: dias, p_monto: monto, p_usos: usos, p_plan_id: planId }
        : { p_dias: dias, p_monto: monto, p_usos: usos },
    );
    if (error) {
      return {
        ok: false,
        sinSql: /PGRST202|does not exist|could not find the function/i.test(
          error.message,
        ),
        error: error.message,
      };
    }
    if (typeof data !== "object" || data === null) {
      return { ok: false, error: "Respuesta inesperada." };
    }
    const fila = data as Record<string, unknown>;
    if (fila.ok === false) {
      return { ok: false, error: texto(fila.motivo) ?? "No se pudo generar." };
    }
    const codigo = texto(fila.codigo);
    if (!codigo) return { ok: false, error: "No se generó un código." };
    return {
      ok: true,
      cupon: {
        codigo,
        diasDuracion: Math.trunc(numero(fila.dias_duracion)),
        montoSaldo: numero(fila.monto_saldo),
        usosTotales: Math.trunc(numero(fila.usos_totales)),
        usosRestantes: Math.trunc(numero(fila.usos_restantes)),
        planNombre: texto(fila.plan_nombre),
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error al generar cupón.",
    };
  }
}

export async function canjearCupon(
  codigo: string,
): Promise<{
  ok: boolean;
  motivo?: string;
  diasAgregados?: number;
  montoAgregado?: number;
  saldoDisponible?: number;
  planNombre?: string | null;
  error?: string;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("canjear_cupon_prepago", {
      p_codigo: codigo.trim(),
    });
    if (error) return { ok: false, error: error.message };
    if (typeof data !== "object" || data === null) {
      return { ok: false, error: "Respuesta inesperada." };
    }
    const fila = data as Record<string, unknown>;
    return {
      ok: fila.ok !== false,
      motivo: texto(fila.motivo) ?? undefined,
      diasAgregados: Math.trunc(numero(fila.dias_agregados)),
      montoAgregado: numero(fila.monto_agregado),
      saldoDisponible: numero(fila.saldo_disponible),
      planNombre: texto(fila.plan_nombre),
      error:
        fila.ok === false
          ? texto(fila.motivo) ?? "Código inválido."
          : undefined,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error al canjear.",
    };
  }
}

/**
 * Mensaje humano para el canje.
 *
 * El RPC devuelve `codigo_invalido` tanto para inexistente, agotado o inactivo:
 * no se enumeran estados. Los errores de red/SQL también caen en un texto
 * genérico para no exponer detalles internos.
 */
export function mensajeCanjeCupon(
  motivo?: string | null,
  error?: string | null,
): string {
  switch ((motivo ?? "").trim()) {
    case "codigo_invalido":
      return "El código no es válido, ya se usó o está agotado.";
    case "sin_negocio":
      return "Tu cuenta todavía no tiene un negocio activo. Terminá el alta y volvé a intentar.";
    case "sin_sesion":
      return "Se venció la sesión: volvé a iniciar sesión y probá de nuevo.";
    default:
      break;
  }

  const detalle = (error ?? "").toLowerCase();
  if (detalle.includes("supabase no configurado")) {
    return "El servicio de suscripciones no está configurado.";
  }
  return "No pudimos canjear el código ahora. Revisá la conexión e intentá de nuevo.";
}
