"use client";

import { useEffect, useRef, useState } from "react";

import { urlVideoLanding } from "@/lib/landing";
import {
  analizarEnlaceYouTube,
  urlMiniaturaYouTube,
} from "@/lib/youtube";
import { cn } from "@/lib/utils";

/**
 * Video de YouTube con carga realmente diferida.
 *
 * Mientras el bloque no se acerca al viewport sólo se descarga la miniatura;
 * el iframe se monta recién ahí. El embed arranca silenciado para respetar la
 * política de autoplay de los navegadores.
 */
export function VideoLanding({
  videoUrl,
  titulo = "Video del comercio",
  className,
}: {
  videoUrl: string;
  titulo?: string;
  className?: string;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const analisis = analizarEnlaceYouTube(videoUrl);
  const embed = urlVideoLanding(videoUrl);

  useEffect(() => {
    if (visible) return;
    const nodo = contenedor.current;
    if (!nodo) return;

    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((entrada) => entrada.isIntersecting)) {
          setVisible(true);
          observador.disconnect();
        }
      },
      { rootMargin: "250px 0px" },
    );

    observador.observe(nodo);
    return () => observador.disconnect();
  }, [visible]);

  if (!analisis || !embed) return null;

  return (
    <div
      ref={contenedor}
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-ink shadow-sm",
        className,
      )}
    >
      {visible ? (
        <iframe
          src={embed}
          title={titulo}
          className="absolute inset-0 h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={urlMiniaturaYouTube(analisis.videoId)}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-85"
          />
          <span className="absolute inset-0 bg-ink/25" aria-hidden="true" />
          <span className="absolute inset-0 grid place-items-center">
            <span className="rounded-full bg-paper/90 px-4 py-2 text-xs font-semibold text-ink shadow-sheet">
              Video
            </span>
          </span>
        </>
      )}
    </div>
  );
}
