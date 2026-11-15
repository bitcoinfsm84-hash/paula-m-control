import { getSupabaseClient } from "@/lib/supabase/client";
import {
  MODULOS_DEFAULT,
  normalizarModulos,
  type ModulosNegocio,
} from "@/lib/modulos";

export { MODULOS_DEFAULT, normalizarModulos, type ModulosNegocio };

export async function actualizarModulos(
  negocioId: string,
  modulos: ModulosNegocio,
): Promise<{ ok: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };
  try {
    const { data, error } = await cliente.rpc("admin_actualizar_modulos", {
      p_negocio_id: negocioId,
      p_modulos: {
        catalogo: modulos.catalogo,
        variantes: modulos.variantes,
        pitch_mode: modulos.pitchMode,
      },
    });
    if (error) return { ok: false, error: error.message };
    if (
      typeof data === "object" &&
      data !== null &&
      (data as Record<string, unknown>).ok === false
    ) {
      return { ok: false, error: "No se pudieron guardar los módulos." };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error al guardar.",
    };
  }
}
