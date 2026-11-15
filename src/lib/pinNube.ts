import { getSupabaseClient } from "@/lib/supabase/client";

export interface EstadoPin {
  ok: boolean;
  hasPin: boolean;
  motivo?: string;
  error?: string;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return typeof valor === "object" && valor !== null
    ? (valor as Record<string, unknown>)
    : null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

export async function estadoPinSeguridad(): Promise<EstadoPin> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, hasPin: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("estado_pin_seguridad");
    if (error) {
      return {
        ok: false,
        hasPin: false,
        error:
          error.code === "42883"
            ? "Aplicá la Fase 26 para habilitar la Bóveda."
            : error.message,
      };
    }
    const fila = objeto(data);
    return { ok: fila?.ok !== false, hasPin: fila?.has_pin === true };
  } catch (error) {
    return {
      ok: false,
      hasPin: false,
      error: error instanceof Error ? error.message : "Error al leer el PIN.",
    };
  }
}

export async function verificarPinSeguridad(
  pin: string,
): Promise<{ ok: boolean; valido: boolean; motivo?: string; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, valido: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("verificar_pin_seguridad", {
      p_pin: pin,
    });
    if (error) return { ok: false, valido: false, error: error.message };
    const fila = objeto(data);
    return {
      ok: fila?.ok !== false,
      valido: fila?.valido === true,
      motivo: texto(fila?.motivo) ?? undefined,
    };
  } catch (error) {
    return {
      ok: false,
      valido: false,
      error: error instanceof Error ? error.message : "Error al verificar.",
    };
  }
}

export async function actualizarPinSeguridad(
  pin: string,
): Promise<{ ok: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("actualizar_pin_seguridad", {
      p_nuevo_pin: pin,
    });
    if (error) return { ok: false, error: error.message };
    const fila = objeto(data);
    if (fila?.ok === false) {
      return {
        ok: false,
        error:
          texto(fila.motivo) === "pin_invalido"
            ? "El PIN debe tener entre 4 y 6 dígitos."
            : "No se pudo guardar el PIN.",
      };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error al guardar el PIN.",
    };
  }
}

/** Envía el email de recuperación de Supabase Auth a la cuenta actual. */
export async function enviarEmailRecuperacionPin(): Promise<{
  ok: boolean;
  email?: string;
  error?: string;
}> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("email_recuperacion_pin");
    if (error) return { ok: false, error: error.message };
    const fila = objeto(data);
    const email = texto(fila?.email);
    if (!email) return { ok: false, error: "No encontramos el email de tu cuenta." };

    const origen =
      typeof window !== "undefined" ? window.location.origin : undefined;
    const { error: envioError } = await cliente.auth.resetPasswordForEmail(email, {
      redirectTo: origen
        ? `${origen}/auth/callback?next=${encodeURIComponent("/admin?resetPin=1")}`
        : undefined,
    });
    if (envioError) return { ok: false, email, error: envioError.message };
    return { ok: true, email };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error al enviar el email.",
    };
  }
}
