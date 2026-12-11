/**
 * Lectura pública del contador de cupos Pro (Fase 2, Tramo 2A).
 *
 * Usa la RPC anónima `contador_pro_publico()` de la Fase 113 y devuelve solo
 * agregados. La decisión de qué texto mostrar vive en `contadorPro.ts`; este
 * archivo no arma copy ni decide escasez.
 *
 * Si la función no está aplicada, devuelve `sin_sql` para que la landing oculte
 * el bloque en vez de mostrar un "0" falso.
 */

import { getSupabasePublico } from "@/lib/supabase/publico";
import {
  normalizarContador,
  type ContadorPro,
} from "@/lib/contadorPro";

export interface ResultadoContadorProNube {
  ok: boolean;
  contador?: ContadorPro;
  motivo?: "sin_sql" | "error";
  error?: string;
}

function esFuncionInexistente(error: {
  code?: string | null;
  message?: string | null;
}): boolean {
  const codigo = (error.code ?? "").toString();
  const mensaje = (error.message ?? "").toLowerCase();
  return (
    codigo === "PGRST202" ||
    codigo === "42883" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

/** Contador público actual, o `sin_sql` si la Fase 113 no está aplicada. */
export async function consultarContadorProPublico(): Promise<ResultadoContadorProNube> {
  const cliente = getSupabasePublico();
  if (!cliente) {
    return { ok: false, motivo: "sin_sql", error: "Supabase no configurado." };
  }

  try {
    const { data, error } = await cliente.rpc("contador_pro_publico");
    if (error) {
      return {
        ok: false,
        motivo: esFuncionInexistente(error) ? "sin_sql" : "error",
        error: error.message,
      };
    }

    const contador = normalizarContador(data);
    if (!contador) {
      return {
        ok: false,
        motivo: "error",
        error: "El contador no devolvió los datos esperados.",
      };
    }

    return { ok: true, contador };
  } catch (fallo) {
    return {
      ok: false,
      motivo: "error",
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
