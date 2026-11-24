import { getSupabasePublico } from "@/lib/supabase/publico";

/**
 * Video publicado en la landing, leído con la anon key.
 *
 * La RPC `contenido_landing_publico()` devuelve solo el `youtube_video_id` (sin
 * URL guardada, autor ni timestamps). Si falta el SQL o no hay video, `null`:
 * la landing no renderiza el bloque.
 */
export async function leerVideoLandingPublico(): Promise<string | null> {
  const cliente = getSupabasePublico();
  if (!cliente) return null;

  try {
    const { data, error } = await cliente.rpc("contenido_landing_publico");
    if (error) return null;
    const fila = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : (data as Record<string, unknown> | null);
    const id = String(fila?.youtube_video_id ?? "").trim();
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
