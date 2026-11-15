"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { AccionesProducto } from "@/components/catalogo/acciones-producto";
import { ZoomImagenProducto } from "@/components/catalogo/zoom-imagen-producto";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  categoriaVisible as categoriaPublica,
  descripcionProducto,
  etiquetaDisponibilidad,
  precioCatalogo,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { cn } from "@/lib/utils";

/**
 * Ficha pública interactiva.
 *
 * Vive en el cliente porque el color elegido cambia la foto principal y el
 * mensaje de WhatsApp. Los datos siguen viniendo del Server Component y los
 * colores se validan/normalizan en `catalogoNube`.
 */

const COLORES_SWATCH: Record<string, string> = {
  negro: "#171512",
  blanco: "#f7f4ed",
  crudo: "#e8ddc7",
  beige: "#d9c9ae",
  marron: "#7b5940",
  marrón: "#7b5940",
  camel: "#b58a5a",
  gris: "#8a8881",
  plata: "#c9c9c4",
  azul: "#2f5f8f",
  celeste: "#9fc8dd",
  verde: "#3f6b4f",
  oliva: "#7d8354",
  rojo: "#b63a3a",
  bordo: "#6f2d38",
  borgoña: "#6f2d38",
  rosa: "#d99aa5",
  fucsia: "#b33a78",
  violeta: "#6d4b8c",
  lila: "#b9a4d4",
  amarillo: "#e0bc4b",
  dorado: "#c5a24a",
};

function colorDeSwatch(color: string): string {
  return COLORES_SWATCH[color.trim().toLowerCase()] ?? "#a69a87";
}

export interface DetalleProductoPublicoProps {
  negocio: NegocioCatalogo;
  producto: ProductoCatalogo;
  referido?: string | null;
  urlVolver: string;
}

export function DetalleProductoPublico({
  negocio,
  producto,
  referido,
  urlVolver,
}: DetalleProductoPublicoProps) {
  const variantes = producto.variantes ?? [];
  const [colorSeleccionado, setColorSeleccionado] = useState<string | null>(
    variantes[0]?.color ?? null,
  );

  const variante = variantes.find(
    (item) => item.color === colorSeleccionado,
  );
  const imagen = variante?.imagen ?? producto.imagen_url;
  const productoConImagen = { ...producto, imagen_url: imagen };
  const disponibilidad = etiquetaDisponibilidad(producto.stock_actual);
  const categoria = categoriaPublica(producto.categoria) || "Catálogo";
  const codigo = producto.codigo?.trim();

  return (
    <div className="mt-6 grid gap-6 lg:mt-9 lg:grid-cols-[minmax(0,56fr)_minmax(0,44fr)] lg:items-start lg:gap-12">
      <ZoomImagenProducto producto={productoConImagen} />

      <div className="lg:pt-1">
        <p className="eyebrow">{categoria}</p>
        <h1 className="mt-2 font-display text-display-sm text-ink">
          {producto.nombre}
        </h1>

        <p className="amount mt-4 text-[2.25rem] font-bold text-ink lg:text-[2.75rem]">
          {precioCatalogo(producto.precio_venta)}
        </p>

        {disponibilidad ? (
          <Badge stamp tilt tone="danger" className="mt-4">
            {disponibilidad}
          </Badge>
        ) : (
          <p className="mt-4 flex items-center gap-2 text-sm text-ink-2">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-accent"
            />
            Disponible
          </p>
        )}

        {codigo ? (
          <p className="mt-3 text-sm text-ink-2">
            Código: <span className="font-mono text-ink">{codigo}</span>
          </p>
        ) : null}

        {variantes.length > 0 ? (
          <div className="mt-6">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-semibold text-ink">Color</p>
              <p
                className="text-sm text-ink-2"
                aria-live="polite"
                aria-atomic="true"
              >
                {colorSeleccionado ?? "Elegí un color"}
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Elegir color del producto"
              className="mt-2 flex flex-wrap gap-2"
            >
              {variantes.map((varianteDisponible) => {
                const activa = varianteDisponible.color === colorSeleccionado;
                return (
                  <button
                    key={varianteDisponible.color}
                    type="button"
                    role="radio"
                    aria-checked={activa}
                    aria-label={`Color ${varianteDisponible.color}`}
                    onClick={() =>
                      setColorSeleccionado(varianteDisponible.color)
                    }
                    className={cn(
                      "focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3 text-sm font-medium transition",
                      activa
                        ? "border-ink bg-ink text-paper"
                        : "border-line bg-surface text-ink-2 hover:border-ink-3 hover:text-ink",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-5 w-5 rounded-full border shadow-inner",
                        activa ? "border-paper/60" : "border-ink/15",
                      )}
                      style={{ backgroundColor: colorDeSwatch(varianteDisponible.color) }}
                    />
                    {varianteDisponible.color}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <p className="mt-5 max-w-prose text-body text-ink-2">
          {descripcionProducto(producto)}
        </p>

        <div className="mt-7 space-y-3">
          <AccionesProducto
            negocio={negocio}
            producto={producto}
            referido={referido}
            colorSeleccionado={colorSeleccionado}
          />

          {referido ? (
            <p className="text-center text-xs text-ink-3">
              Te recomendó{" "}
              <span className="font-semibold text-ink-2">{referido}</span>
            </p>
          ) : null}

          <Link
            href={urlVolver}
            className={cn(
              buttonVariants({ variant: "outline", size: "md" }),
              "w-full gap-2",
            )}
          >
            Ir al inicio del catálogo
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4"
              strokeWidth={1.75}
            />
          </Link>
        </div>
      </div>
    </div>
  );
}
