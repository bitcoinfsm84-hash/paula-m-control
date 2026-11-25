"use client";

import { getSupabaseClient } from "@/lib/supabase/client";
import { analizarEnlaceYouTube } from "./youtube";
import {
  normalizarVideosLanding,
  videosParaNube,
  type VideoLanding,
} from "./videosLanding";

/**
 * Contenido de la landing desde el panel de Superadmin.
 *
 * - Lectura/escritura pasan por RPCs SECURITY DEFINER que exigen superadmin.
 * - Si la Fase 77 no está aplicada, se informa `sinSql` y la UI no finge que
 *   guardó: el link se puede validar y previsualizar, pero no persistir.
 */

export interface ContenidoLanding {
  youtubeUrl: string | null;
  videoId: string | null;
  actualizadoEn: string | null;
}

export interface ResultadoContenido {
  ok: boolean;
  contenido?: ContenidoLanding;
  sinSql?: boolean;
  error?: string;
}

function esFaltaSql(mensaje: string): boolean {
  return /PGRST202|does not exist|schema cache|could not find the function|function .* not found/i.test(
    mensaje,
  );
}

function mensajeAmigable(mensaje: string): string {
  if (esFaltaSql(mensaje)) {
    return "Falta aplicar el SQL de la Fase 77 para guardar el video.";
  }
  if (/no_autorizado|permission denied|row-level security/i.test(mensaje)) {
    return "Solo una cuenta superadmin puede cambiar el video de la landing.";
  }
  return "No pudimos leer o guardar el video. Revisá la conexión e intentá de nuevo.";
}

function filaAContenido(fila: Record<string, unknown> | null | undefined): ContenidoLanding {
  const youtubeUrl = String(fila?.youtube_url ?? "").trim() || null;
  const videoId = String(fila?.youtube_video_id ?? "").trim() || null;
  return {
    youtubeUrl,
    videoId: videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null,
    actualizadoEn: String(fila?.actualizado_en ?? "").trim() || null,
  };
}

export async function leerContenidoLandingAdmin(): Promise<ResultadoContenido> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("contenido_landing_admin");
    if (error) {
      return {
        ok: false,
        sinSql: esFaltaSql(error.message),
        error: mensajeAmigable(error.message),
      };
    }

    const fila = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : (data as Record<string, unknown> | null);
    return { ok: true, contenido: filaAContenido(fila) };
  } catch {
    return { ok: false, error: "No pudimos leer el video de la landing." };
  }
}

export async function guardarContenidoLanding(
  url: string | null,
): Promise<ResultadoContenido & { sinSql?: boolean }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  const limpio = String(url ?? "").trim();
  const analisis = limpio ? analizarEnlaceYouTube(limpio) : null;
  if (limpio && !analisis) {
    return { ok: false, error: "El link no parece un video válido de YouTube." };
  }

  try {
    const { error } = await cliente.rpc("guardar_contenido_landing", {
      p_youtube_url: analisis?.url ?? null,
      p_video_id: analisis?.videoId ?? null,
    });

    if (error) {
      return {
        ok: false,
        sinSql: esFaltaSql(error.message),
        error: mensajeAmigable(error.message),
      };
    }

    return {
      ok: true,
      contenido: {
        youtubeUrl: analisis?.url ?? null,
        videoId: analisis?.videoId ?? null,
        actualizadoEn: new Date().toISOString(),
      },
    };
  } catch {
    return { ok: false, error: "No pudimos guardar el video." };
  }
}

/* -------------------------------------------------------------------------- */
/* Fase 80: lista de hasta 3 videos                                           */
/* -------------------------------------------------------------------------- */

export interface ResultadoVideos {
  ok: boolean;
  videos: VideoLanding[];
  sinSql?: boolean;
  error?: string;
}

/**
 * Lee la lista de videos (1 a 3). Si la Fase 80 todavía no está aplicada,
 * devuelve `sinSql` y la UI cae al video único de la Fase 77.
 */
export async function leerVideosLandingAdmin(): Promise<ResultadoVideos> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, videos: [], error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("contenido_landing_videos_publico");
    if (error) {
      return {
        ok: false,
        videos: [],
        sinSql: esFaltaSql(error.message),
        error: mensajeAmigable(error.message),
      };
    }

    const fila = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : (data as Record<string, unknown> | null);
    return { ok: true, videos: normalizarVideosLanding(fila?.videos) };
  } catch {
    return { ok: false, videos: [], error: "No pudimos leer los videos de la landing." };
  }
}

/** Guarda la lista completa (0 a 3 videos), orden incluido. */
export async function guardarVideosLanding(
  videos: readonly VideoLanding[],
): Promise<ResultadoVideos> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, videos: [], error: "Supabase no configurado." };

  const lista = normalizarVideosLanding(videosParaNube(videos));

  try {
    const { error } = await cliente.rpc("guardar_videos_landing", {
      p_videos: videosParaNube(lista),
    });

    if (error) {
      return {
        ok: false,
        videos: [],
        sinSql: esFaltaSql(error.message),
        error: mensajeAmigable(error.message),
      };
    }

    return { ok: true, videos: lista };
  } catch {
    return { ok: false, videos: [], error: "No pudimos guardar los videos." };
  }
}
