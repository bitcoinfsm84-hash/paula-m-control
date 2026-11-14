import { MessageCircle } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  linkWhatsappNegocio,
  type NegocioCatalogo,
} from "@/lib/catalogo";
import { cn } from "@/lib/utils";

export interface SinProductosProps {
  negocio: NegocioCatalogo;
}

/**
 * Vidriera vacía: el negocio existe, pero todavía no publicó productos.
 *
 * No es un error ni un 404: es un estado honesto y tranquilo. Si hay teléfono,
 * la clienta puede escribir igual; si no, se le pide volver más tarde.
 */
export function SinProductos({ negocio }: SinProductosProps) {
  const whatsapp = linkWhatsappNegocio(
    negocio.telefono,
    negocio.nombre_negocio,
  );

  return (
    <section
      aria-labelledby="vidriera-vacia"
      className="mt-7 border-y border-line bg-surface px-5 py-10 text-center sm:mt-8 sm:py-12"
    >
      <p className="eyebrow">Vidriera</p>
      <h2
        id="vidriera-vacia"
        className="mx-auto mt-2 max-w-md font-display text-title text-ink"
      >
        La vidriera está vacía por ahora
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-ink-2">
        Estamos preparando la próxima colección. Escribinos y te contamos qué
        está por llegar.
      </p>

      {whatsapp ? (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            buttonVariants({ variant: "primary", size: "md" }),
            "mt-5 gap-2",
          )}
        >
          <MessageCircle
            aria-hidden="true"
            className="h-4 w-4"
            strokeWidth={1.75}
          />
          Escribir por WhatsApp
        </a>
      ) : (
        <p className="mt-4 text-xs text-ink-3">
          Volvé a entrar en un rato para ver las novedades.
        </p>
      )}
    </section>
  );
}
