import { Instagram, MessageCircle } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { linkWhatsappNegocio, type NegocioCatalogo } from "@/lib/catalogo";
import { cn } from "@/lib/utils";
import { LogoNegocio } from "./logo-negocio";
import { textoProductos } from "./helpers";

export interface EncabezadoCatalogoProps {
  negocio: NegocioCatalogo;
  cantidadProductos: number;
  /** Nombre de la vendedora del `?ref=`, ya saneado (Fase 51 / E1). */
  vendedorNombre?: string | null;
}

/**
 * Encabezado de la vidriera.
 *
 * Móvil: marca + nombre apilados y el CTA a lo ancho. Escritorio: composición
 * asimétrica con el nombre en Fraunces grande a la izquierda y el CTA alineado
 * abajo a la derecha, cerrada por una línea fina. Es una portada de local, no
 * un hero de startup: sin fondo, sin tarjeta, sin sombra.
 */
export function EncabezadoCatalogo({
  negocio,
  cantidadProductos,
  vendedorNombre,
}: EncabezadoCatalogoProps) {
  const whatsapp = linkWhatsappNegocio(
    negocio.telefono,
    negocio.nombre_negocio,
  );
  const instagram =
    negocio.instagram_url && /^https:\/\//i.test(negocio.instagram_url)
      ? negocio.instagram_url
      : null;

  return (
    <header className="border-b border-line pb-7 sm:pb-8 lg:pb-10">
      <div className="flex items-center gap-3">
        <LogoNegocio negocio={negocio} tamano={52} />
        <div className="min-w-0">
          <p className="eyebrow">Catálogo</p>
          <p className="tabular mt-1 text-sm text-ink-3">
            {textoProductos(cantidadProductos)}
          </p>
          {vendedorNombre ? (
            <p className="mt-0.5 text-sm text-ink-3">
              Recomendado por{" "}
              <span className="font-semibold text-ink-2">{vendedorNombre}</span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-5 sm:mt-7 lg:mt-9 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
        <h1 className="max-w-4xl font-display text-display-sm text-ink lg:text-display">
          {negocio.nombre_negocio}
        </h1>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        {whatsapp ? (
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants({ variant: "primary", size: "md" }),
              "w-full shrink-0 gap-2 sm:w-auto",
            )}
          >
            <MessageCircle
              aria-hidden="true"
              className="h-4 w-4"
              strokeWidth={1.75}
            />
            Contactar por WhatsApp
          </a>
        ) : null}
        {instagram ? (
          <a
            href={instagram}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants({ variant: "outline", size: "md" }),
              "w-full shrink-0 gap-2 sm:w-auto",
            )}
          >
            <Instagram aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            Seguinos en Instagram
          </a>
        ) : null}
        </div>
      </div>
    </header>
  );
}
