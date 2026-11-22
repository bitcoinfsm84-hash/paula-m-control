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
  /** Texto alternativo; en la grilla va vacío porque el nombre ya es el link. */
  alt?: string;
  /** Cuadrado para grillas compactas; 4:5 para tiras y favoritos. */
  aspecto?: "4/5" | "square";
  /** `cover` para el encuadre vertical del catálogo; `contain` para fichas. */
  encuadre?: "contain" | "cover";
}

/**
 * Foto 4:5 de un producto con su respaldo de monograma.
 *
 * La proporción vertical (tipo Instagram) mantiene la grilla pareja aunque cada
 * foto tenga otra medida. `object-cover` recorta sin deformar y `loading=lazy`
 * evita descargar fotos fuera de pantalla en el celular.
 */
export function ImagenProducto({
  producto,
  lazy = true,
  className,
  alt,
  aspecto = "4/5",
  encuadre = "contain",
}: ImagenProductoProps) {
  const imagen =
    urlImagenVisible(producto.imagen_url) ??
    urlImagenVisible(producto.imagenes?.[0]);
  const respaldo = initials(producto.nombre) || "?";
  const textoAlt = alt ?? producto.nombre;

  return (
    <div
      className={cn(
        "marco-foto-vertical relative w-full overflow-hidden rounded-xl border border-line bg-surface",
        aspecto === "square" ? "aspect-square" : "aspect-[4/5]",
        className,
      )}
    >
      {imagen ? (
        <ImagenConRespaldo
          src={imagen}
          alt={textoAlt}
          respaldo={respaldo}
          loading={lazy ? "lazy" : "eager"}
          className={cn(
            "h-full w-full",
            encuadre === "cover" ? "object-cover" : "object-contain p-2",
          )}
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
