"use client";

import { getSupabaseClient } from "@/lib/supabase/client";
import { normalizarPlanesPublicos } from "./planesPublicos";
import type { PlanPublico } from "./planesComerciales";

/**
 * Misma lectura pública que la landing, pero desde el navegador.
 *
 * La usa la pantalla de contratación para mostrar el precio vigente sin
 * depender del bundle estático de la landing. Si falla, el llamador cae a
 * `PLANES_COMERCIALES`.
 */
export async function leerPlanesPublicosCliente(): Promise<PlanPublico[]> {
  const cliente = getSupabaseClient();
  if (!cliente) return [];

  try {
    const { data, error } = await cliente.rpc("planes_publicos");
    if (error) return [];
    return normalizarPlanesPublicos(data);
  } catch {
    return [];
  }
}
