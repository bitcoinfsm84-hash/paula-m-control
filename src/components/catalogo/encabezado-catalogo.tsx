import { Instagram, MessageCircle } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { linkWhatsappNegocio, type NegocioCatalogo } from "@/lib/catalogo";
import { cn } from "@/lib/utils";
import { LogoNegocio } from "./logo-negocio";
import { textoProductos } from "./helpers";
import { BotonModoCatalogo } from "./tema-catalogo";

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
    <header className="border-b border-line pb-4 sm:pb-5">
      <div className="flex items-center gap-2.5">
        <LogoNegocio negocio={negocio} tamano={42} />
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Catálogo</p>
          <p className="tabular mt-0.5 text-xs text-ink-3">
            {textoProductos(cantidadProductos)}
            {vendedorNombre ? (
              <> · Recomendado por <span className="font-semibold text-ink-2">{vendedorNombre}</span></>
            ) : null}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <BotonModoCatalogo />
          {instagram ? (
            <a
              href={instagram}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Seguinos en Instagram"
              className={cn(
                buttonVariants({ variant: "outline", size: "icon" }),
                "h-11 w-11",
              )}
            >
              <Instagram aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            </a>
          ) : null}
          {whatsapp ? (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Contactar por WhatsApp"
              className={cn(
                buttonVariants({ variant: "primary", size: "icon" }),
                "h-11 w-11",
              )}
            >
              <MessageCircle aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            </a>
          ) : null}
        </div>
      </div>

      <h1 className="mt-3 max-w-4xl font-display text-2xl leading-tight text-ink sm:text-3xl lg:text-4xl">
        {negocio.nombre_negocio}
      </h1>
    </header>
  );
}
