"use client";

import * as React from "react";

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
 * Imagen pública con respaldo textual.
 *
 * Las fotos del catálogo viven en Storage (o vienen como data URL): si la URL
 * está rota, vence o la red falla, un `<img>` vacío deja un hueco gris. Acá, al
 * primer error, se reemplaza por el monograma del producto o del negocio.
 *
 * Es el único componente de imagen con estado; el resto del catálogo sigue
 * siendo server-side.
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
  const [fallo, setFallo] = React.useState(false);

  // Si cambia la URL (por ejemplo al navegar entre productos sin remontar),
  // volvemos a intentar cargar la nueva.
  React.useEffect(() => {
    setFallo(false);
  }, [src]);

  if (fallo) {
    return (
      <span aria-hidden="true" className={respaldoClassName}>
        {respaldo}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding={decoding}
      className={className}
      onError={() => setFallo(true)}
    />
  );
}
