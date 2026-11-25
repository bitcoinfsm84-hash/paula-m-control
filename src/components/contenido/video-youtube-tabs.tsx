"use client";

import { useState } from "react";

import { VideoYouTube } from "@/components/contenido/video-youtube";
import { etiquetaVideo, type VideoLanding } from "@/lib/videosLanding";
import { cn } from "@/lib/utils";

/**
 * Un solo reproductor con pestañas compactas (1 a 3 videos).
 *
 * El iframe sigue montándose sólo al tocar "Ver video" y se remonta al cambiar
 * de pestaña (`key`), así no queda reproduciendo el video anterior.
 */
export function VideoYouTubeTabs({
  videos,
  titulo,
}: {
  videos: readonly VideoLanding[];
  titulo?: string;
}) {
  const [activo, setActivo] = useState(0);
  if (videos.length === 0) return null;

  const indice = Math.min(activo, videos.length - 1);
  const actual = videos[indice];

  return (
    <div className="space-y-3">
      <VideoYouTube
        key={actual.videoId}
        videoId={actual.videoId}
        titulo={actual.titulo ?? titulo}
      />

      {videos.length > 1 ? (
        <div
          role="tablist"
          aria-label="Videos de la landing"
          className="flex flex-wrap gap-1.5"
        >
          {videos.map((video, posicion) => {
            const elegido = posicion === indice;
            return (
              <button
                key={video.videoId}
                type="button"
                role="tab"
                aria-selected={elegido}
                onClick={() => setActivo(posicion)}
                className={cn(
                  "focus-ring inline-flex min-h-[36px] max-w-full items-center truncate rounded-full border px-3 text-xs font-semibold transition",
                  elegido
                    ? "border-ink bg-ink text-paper"
                    : "border-line bg-surface text-ink-2 hover:bg-surface-2 hover:text-ink",
                )}
              >
                {etiquetaVideo(video, posicion)}
              </button>
            );
          })}
        </div>
      ) : null}

      {actual.descripcion ? (
        <p className="max-w-prose text-sm text-ink-2">{actual.descripcion}</p>
      ) : null}
    </div>
  );
}
