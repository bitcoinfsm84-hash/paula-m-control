"use client";

import { useState } from "react";
import { Play } from "lucide-react";

import {
  urlEmbedYouTube,
  urlMiniaturaYouTube,
} from "@/lib/youtube";
import { cn } from "@/lib/utils";

/**
 * Reproductor de YouTube con carga bajo demanda.
 *
 * Hasta que la persona hace clic no se monta el iframe: solo se descarga la
 * miniatura. Así el video no suma peso ni cookies de YouTube al abrir la
 * landing; tampoco aparece si no hay `videoId` válido.
 */
export function VideoYouTube({
  videoId,
  titulo = "Video de Paula M control",
  className,
}: {
  videoId: string | null | undefined;
  titulo?: string;
  className?: string;
}) {
  const [reproduciendo, setReproduciendo] = useState(false);
  const [sinMiniatura, setSinMiniatura] = useState(false);

  if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;

  return (
    <div
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-ink",
        className,
      )}
    >
      {reproduciendo ? (
        <iframe
          src={urlEmbedYouTube(videoId)}
          title={titulo}
          className="absolute inset-0 h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button
          type="button"
          onClick={() => setReproduciendo(true)}
          aria-label={`Reproducir: ${titulo}`}
          className="focus-ring group absolute inset-0 flex items-center justify-center"
        >
          {!sinMiniatura ? (
            <img
              src={urlMiniaturaYouTube(videoId)}
              alt={titulo}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setSinMiniatura(true)}
              className="absolute inset-0 h-full w-full object-cover opacity-85 transition group-hover:opacity-100"
            />
          ) : null}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-ink/35 transition group-hover:bg-ink/25"
          />
          <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-paper text-ink shadow-sheet transition group-hover:scale-105">
            <Play aria-hidden="true" className="ml-1 h-7 w-7 fill-current" />
          </span>
          <span className="absolute bottom-3 left-3 rounded-full bg-paper/90 px-3 py-1 text-xs font-semibold text-ink">
            Ver video
          </span>
        </button>
      )}
    </div>
  );
}
