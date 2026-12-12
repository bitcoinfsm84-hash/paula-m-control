"use client";

import { useEffect, useState } from "react";
import { X, ZoomIn } from "lucide-react";

import { initials } from "@/lib/format";
import type { ProductoCatalogo } from "@/lib/catalogo";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

export interface ZoomImagenProductoProps {
  producto: ProductoCatalogo;
}

/**
 * Foto grande de la ficha con zoom a pantalla completa.
 *
 * Muestra la imagen en su resolución original (4:5 en pantalla) y al tocarla
 * abre un visor `role=dialog` con la foto completa (`object-contain`). Se cierra
 * con la X, tocando el fondo o con Escape; bloquea el scroll de fondo mientras
 * está abierto.
 */
export function ZoomImagenProducto({ producto }: ZoomImagenProductoProps) {
  const [abierto, setAbierto] = useState(false);
  const imagen = urlImagenVisible(producto.imagen_url);
  const respaldo = initials(producto.nombre) || "?";

  useEffect(() => {
    if (!abierto) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const alTeclear = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAbierto(false);
    };
    window.addEventListener("keydown", alTeclear);

    return () => {
      document.body.style.overflow = anterior;
      window.removeEventListener("keydown", alTeclear);
    };
  }, [abierto]);

  return (
    <>
      <div className="marco-foto-vertical relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-line bg-surface">
        {imagen ? (
          <button
            type="button"
            onClick={() => setAbierto(true)}
            aria-label={`Ampliar foto de ${producto.nombre}`}
            className="focus-ring block h-full w-full cursor-zoom-in"
          >
            <ImagenConRespaldo
              src={imagen}
              alt={producto.nombre}
              respaldo={respaldo}
              loading="eager"
              className="h-full w-full object-cover"
              respaldoClassName="flex h-full w-full items-center justify-center font-display text-[clamp(2rem,8vw,3.5rem)] font-semibold leading-none text-ink-3"
            />
          </button>
        ) : (
          <div
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center font-display text-[clamp(2rem,8vw,3.5rem)] font-semibold leading-none text-ink-3"
          >
            {respaldo}
          </div>
        )}

        {imagen ? (
          <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-ink/70 px-3 py-1.5 text-xs font-medium text-paper">
            <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
            Tocá para ampliar
          </span>
        ) : null}
      </div>

      {abierto && imagen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Foto ampliada de ${producto.nombre}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/90 p-4"
          onClick={() => setAbierto(false)}
        >
          <button
            type="button"
            onClick={() => setAbierto(false)}
            aria-label="Cerrar foto ampliada"
            className="focus-ring absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-paper/10 text-paper hover:bg-paper/20"
          >
            <X aria-hidden="true" className="h-6 w-6" />
          </button>
          <ImagenConRespaldo
            src={imagen}
            alt={producto.nombre}
            respaldo={respaldo}
            loading="eager"
            className="max-h-[90vh] max-w-full rounded-md object-contain"
            respaldoClassName="font-display text-4xl font-semibold text-paper"
          />
        </div>
      ) : null}
    </>
  );
}
