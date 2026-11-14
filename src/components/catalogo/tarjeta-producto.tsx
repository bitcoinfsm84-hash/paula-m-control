import Link from "next/link";
import { MessageCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  etiquetaDisponibilidad,
  linkWhatsappProducto,
  precioCatalogo,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { ImagenProducto } from "./imagen-producto";

export interface TarjetaProductoProps {
  negocio: NegocioCatalogo;
  producto: ProductoCatalogo;
}

/**
 * Ficha de la vidriera: foto 3:4, nombre y precio debajo, sin marco de tarjeta.
 *
 * La imagen + el nombre son UN solo link a la ficha (no hay links anidados).
 * "Consultar" es un link aparte a WhatsApp; si el negocio no cargó teléfono,
 * no se renderiza para no ofrecer una acción rota.
 */
export function TarjetaProducto({
  negocio,
  producto,
}: TarjetaProductoProps) {
  const whatsapp = linkWhatsappProducto(
    negocio.telefono,
    producto.nombre,
  );
  const disponibilidad = etiquetaDisponibilidad(producto.stock_actual);
  const agotado = producto.stock_actual <= 0;

  return (
    <article className="group flex h-full flex-col">
      <Link
        href={urlProducto(negocio.slug, producto.id)}
        className="focus-ring block rounded-sm"
      >
        <ImagenProducto producto={producto} />
        <h3 className="mt-2.5 line-clamp-2 text-body font-medium leading-snug text-ink group-hover:underline group-hover:underline-offset-4">
          {producto.nombre}
        </h3>
      </Link>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="amount text-[1.2rem] text-ink sm:text-[1.35rem]">
          {precioCatalogo(producto.precio_venta)}
        </span>
        {disponibilidad ? (
          <Badge stamp tone={agotado ? "danger" : "amber"}>
            {disponibilidad}
          </Badge>
        ) : null}
      </div>

      {whatsapp ? (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="focus-ring -ml-1 mt-auto inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-md px-1 pt-1 text-sm font-semibold text-accent hover:underline"
        >
          <MessageCircle
            aria-hidden="true"
            className="h-4 w-4"
            strokeWidth={1.75}
          />
          Consultar
          <span className="sr-only"> por WhatsApp</span>
        </a>
      ) : null}
    </article>
  );
}
