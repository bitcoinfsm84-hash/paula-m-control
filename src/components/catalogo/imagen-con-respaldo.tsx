"use client";

import * as React from "react";
import Image from "next/image";

import {
  esImagenExternaOptimizable,
  urlProxyImagen,
} from "./helpers";

export interface ImagenConRespaldoProps {
  src: string;
  alt: string;
  /** Texto que se muestra si la imagen no carga (iniciales, marca, etc.). */
  respaldo: string;
  className?: string;
  respaldoClassName?: string;
  loading?: "lazy" | "eager";
  decoding?: "async" | "sync" | "auto";
}

/**
 * Imagen pública con respaldo textual y tres intentos para fotos externas.
 *
 * 1. `next/image` con el optimizador de Vercel (descarga server-side y sirve
 *    same-origin).
 * 2. `<img>` nativo directo al CDN.
 * 3. Proxy same-origin `/api/imagen-remota` (para redes que bloquean el CDN).
 * 4. Monograma si todo falla.
 *
 * Las fotos de Supabase Storage/data URLs no pasan por el optimizador ni por el
 * proxy: se renderizan nativas, como antes.
 */
export function ImagenConRespaldo({
  src,
  alt,
  respaldo,
  className,
  respaldoClassName,
  loading = "lazy",
  decoding = "async",
}: ImagenConRespaldoProps): React.ReactElement {
  const [paso, setPaso] = React.useState(0);
  const [cargada, setCargada] = React.useState(false);

  // Si cambia la URL (por ejemplo al navegar entre productos sin remontar),
  // volvemos a intentar cargar la nueva.
  React.useEffect(() => {
    setPaso(0);
    setCargada(false);
  }, [src]);

  if (paso >= 3) {
    return (
      <span aria-hidden="true" className={respaldoClassName}>
        {respaldo}
      </span>
    );
  }

  const externa = esImagenExternaOptimizable(src);
  const proxy = externa ? urlProxyImagen(src) : null;
  const clasesImagen = [
    className,
    "relative z-10 transition-opacity duration-300 ease-paper",
    cargada ? "opacity-100" : "opacity-0",
  ]
    .filter(Boolean)
    .join(" ");

  const respaldoVisible = (
    <span
      aria-hidden="true"
      style={{ position: "absolute", inset: 0 }}
      className={["flex items-center justify-center", respaldoClassName]
        .filter(Boolean)
        .join(" ")}
    >
      {respaldo}
    </span>
  );

  if (externa && paso === 0) {
    return (
      <>
        {respaldoVisible}
        <Image
          src={src}
          alt={alt}
          width={800}
          height={1000}
          sizes="(max-width: 640px) 90vw, (max-width: 1024px) 33vw, 25vw"
          loading={loading}
          className={clasesImagen}
          onLoad={() => setCargada(true)}
          onError={() => setPaso(1)}
        />
      </>
    );
  }

  if (externa && paso === 2 && proxy) {
    return (
      <>
        {respaldoVisible}
        <img
          src={proxy}
          alt={alt}
          loading={loading}
          decoding={decoding}
          className={clasesImagen}
          onLoad={() => setCargada(true)}
          onError={() => setPaso(3)}
        />
      </>
    );
  }

  return (
    <>
      {respaldoVisible}
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding={decoding}
        // Algunos CDNs de fotos de prueba bloquean el hotlink por referer.
        referrerPolicy="no-referrer"
        className={clasesImagen}
        onLoad={() => setCargada(true)}
        onError={() => setPaso(externa ? 2 : 3)}
      />
    </>
  );
}
