"use client";

import * as React from "react";

import { esImagenExternaOptimizable, urlProxyImagen } from "./helpers";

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
 * Imagen pública con respaldo textual y dos intentos para fotos externas.
 *
 * Se usa `<img>` nativo a propósito: las fotos del catálogo vienen de Supabase
 * Storage, data URLs o CDNs externos y no queremos que el optimizador de
 * Next.js / Vercel las bloquee o las sirva con un tamaño inesperado.
 *
 * El monograma se pinta siempre detrás de la foto; la foto se superpone cuando
 * el navegador la decodifica. Si falla, el respaldo ya está visible.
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

  React.useEffect(() => {
    setPaso(0);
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
    "relative z-10",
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
        // Algunos CDNs de fotos bloquean el hotlink por referer.
        referrerPolicy="no-referrer"
        className={clasesImagen}
        onError={() => setPaso(externa ? 2 : 3)}
      />
    </>
  );
}
