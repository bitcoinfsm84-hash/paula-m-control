import { getSupabasePublico } from "@/lib/supabase/publico";
import { normalizarVideosLanding, type VideoLanding } from "./videosLanding";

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

/**
 * Videos publicados en la landing (Fase 80), con compatibilidad hacia atrás:
 *
 * 1. Si la Fase 80 está aplicada y hay lista → esa lista (1 a 3).
 * 2. Si todavía hay un solo video de la Fase 77 → lista de 1, sin título.
 * 3. Si no hay nada o la base falla → `[]` y el bloque no se renderiza.
 */
export async function leerVideosLandingPublico(): Promise<VideoLanding[]> {
  const cliente = getSupabasePublico();
  if (!cliente) return [];

  try {
    const { data, error } = await cliente.rpc("contenido_landing_videos_publico");
    if (!error) {
      const fila = Array.isArray(data)
        ? (data[0] as Record<string, unknown> | undefined)
        : (data as Record<string, unknown> | null);
      const lista = normalizarVideosLanding(fila?.videos);
      if (lista.length > 0) return lista;
    }
  } catch {
    /* cae al video único legacy */
  }

  const videoId = await leerVideoLandingPublico();
  return videoId ? [{ videoId, titulo: null, descripcion: null }] : [];
}
