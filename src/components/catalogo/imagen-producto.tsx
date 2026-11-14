import { initials } from "@/lib/format";
import type { ProductoCatalogo } from "@/lib/catalogo";
import { cn } from "@/lib/utils";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

export interface ImagenProductoProps {
  producto: ProductoCatalogo;
  /** En la ficha la foto es protagonista: ahí conviene cargarla sin lazy. */
  lazy?: boolean;
  className?: string;
}

/**
 * Foto 3:4 de un producto con su respaldo de monograma.
 *
 * `object-cover` mantiene la retícula pareja aunque cada foto tenga otra
 * proporción. El fallback usa las iniciales del producto sobre papel, sin
 * placeholders de terceros ni imágenes de relleno.
 */
export function ImagenProducto({
  producto,
  lazy = true,
  className,
}: ImagenProductoProps) {
  const imagen = urlImagenVisible(producto.imagen_url);
  const respaldo = initials(producto.nombre) || "?";

  return (
    <div
      className={cn(
        "relative aspect-[3/4] w-full overflow-hidden rounded-sm bg-surface-2",
        imagen ? "" : "border border-line",
        className,
      )}
    >
      {imagen ? (
        <ImagenConRespaldo
          src={imagen}
          alt={producto.nombre}
          respaldo={respaldo}
          loading={lazy ? "lazy" : "eager"}
          className="h-full w-full object-cover"
          respaldoClassName="flex h-full w-full items-center justify-center font-display text-[clamp(1.75rem,6vw,2.75rem)] font-semibold leading-none text-ink-3"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center"
        >
          <span className="font-display text-[clamp(1.75rem,6vw,2.75rem)] font-semibold leading-none text-ink-3">
            {respaldo}
          </span>
        </div>
      )}
    </div>
  );
}
