/**
 * Lista de videos de la landing (Fase 80).
 *
 * Módulo puro (sin React ni Supabase) para poder testearlo con `node --test`.
 * Acepta tanto la forma que devuelve la base (`video_id`) como la del editor
 * (`videoId`) y normaliza a un único modelo:
 *
 *   { videoId, titulo, descripcion }
 *
 * Reglas: ids de 11 caracteres, sin repetidos (gana la primera aparición),
 * máximo 3, textos recortados y `null` cuando quedan vacíos.
 */

export const MAX_VIDEOS_LANDING = 3;
export const TITULO_VIDEO_MAX = 120;
export const DESCRIPCION_VIDEO_MAX = 300;

export interface VideoLanding {
  videoId: string;
  titulo: string | null;
  descripcion: string | null;
}

const ID_VIDEO = /^[A-Za-z0-9_-]{11}$/;

function textoONulo(valor: unknown, tope: number): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim().slice(0, tope);
  return limpio ? limpio : null;
}

/** Normaliza la lista de la base o del editor descartando basura. */
export function normalizarVideosLanding(valor: unknown): VideoLanding[] {
  if (!Array.isArray(valor)) return [];

  const videos: VideoLanding[] = [];
  const vistos = new Set<string>();

  for (const item of valor) {
    if (!item || typeof item !== "object") continue;
    const registro = item as Record<string, unknown>;
    const crudo = registro.videoId ?? registro.video_id;
    const videoId = typeof crudo === "string" ? crudo.trim() : "";
    if (!ID_VIDEO.test(videoId) || vistos.has(videoId)) continue;

    vistos.add(videoId);
    videos.push({
      videoId,
      titulo: textoONulo(registro.titulo, TITULO_VIDEO_MAX),
      descripcion: textoONulo(registro.descripcion, DESCRIPCION_VIDEO_MAX),
    });

    if (videos.length >= MAX_VIDEOS_LANDING) break;
  }

  return videos;
}

/** Forma que espera la RPC (`snake_case`). */
export function videosParaNube(
  videos: readonly VideoLanding[],
): Array<{ video_id: string; titulo: string | null; descripcion: string | null }> {
  return videos.map((video) => ({
    video_id: video.videoId,
    titulo: video.titulo,
    descripcion: video.descripcion,
  }));
}

/** Mueve un video una posición; fuera de rango devuelve la misma lista. */
export function moverVideo(
  videos: readonly VideoLanding[],
  indice: number,
  delta: number,
): VideoLanding[] {
  const destino = indice + delta;
  if (indice < 0 || indice >= videos.length) return [...videos];
  if (destino < 0 || destino >= videos.length) return [...videos];

  const copia = [...videos];
  [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
  return copia;
}

/** Agrega el video si hay lugar y no está repetido. */
export function agregarVideo(
  videos: readonly VideoLanding[],
  video: VideoLanding,
): VideoLanding[] {
  if (videos.length >= MAX_VIDEOS_LANDING) return [...videos];
  if (videos.some((item) => item.videoId === video.videoId)) return [...videos];
  return [...videos, video];
}

/** Quita el video de esa posición; fuera de rango no cambia nada. */
export function quitarVideo(
  videos: readonly VideoLanding[],
  indice: number,
): VideoLanding[] {
  if (indice < 0 || indice >= videos.length) return [...videos];
  return videos.filter((_, posicion) => posicion !== indice);
}

/** Nombre de la pestaña: el título o `Video N`. */
export function etiquetaVideo(video: VideoLanding, indice: number): string {
  const titulo = (video.titulo ?? "").trim();
  return titulo || `Video ${indice + 1}`;
}

/** ¿Cambió la lista (cantidad, orden o textos)? */
export function videosCambiaron(
  a: readonly VideoLanding[],
  b: readonly VideoLanding[],
): boolean {
  if (a.length !== b.length) return true;

  return a.some((video, indice) => {
    const otro = b[indice];
    return (
      !otro ||
      video.videoId !== otro.videoId ||
      (video.titulo ?? "") !== (otro.titulo ?? "") ||
      (video.descripcion ?? "") !== (otro.descripcion ?? "")
    );
  });
}
