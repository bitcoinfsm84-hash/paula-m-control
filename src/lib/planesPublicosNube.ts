import { getSupabasePublico } from "@/lib/supabase/publico";
import { normalizarPlanesPublicos } from "./planesPublicos";
import type { PlanPublico } from "./planesComerciales";

/**
 * Lectura pública de los planes vigentes (sin ids ni datos internos).
 *
 * Usa la anon key y la RPC `planes_publicos()` (SECURITY DEFINER). Si la RPC
 * todavía no está aplicada, no hay red o Supabase no está configurado, devuelve
 * `[]` para que la landing use `PLANES_COMERCIALES` como respaldo.
 *
 * No se cachea en memoria: `/inicio` es dinámica y cada visita (o cada cambio
 * en Superadmin) se refleja en la próxima carga.
 */
export async function leerPlanesPublicos(): Promise<PlanPublico[]> {
  const cliente = getSupabasePublico();
  if (!cliente) return [];

  try {
    const { data, error } = await cliente.rpc("planes_publicos");
    if (error) return [];
    return normalizarPlanesPublicos(data);
  } catch {
    return [];
  }
}
