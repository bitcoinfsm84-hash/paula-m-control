import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArrowRight, MessageCircle } from "lucide-react";

import { LogoNegocio } from "@/components/catalogo/logo-negocio";
import { ImagenProducto } from "@/components/catalogo/imagen-producto";
import {
  categoriaVisible,
  imagenParaCompartir,
} from "@/components/catalogo/helpers";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  descripcionProducto,
  etiquetaDisponibilidad,
  linkWhatsappProducto,
  precioCatalogo,
  urlCatalogo,
  urlProducto,
} from "@/lib/catalogo";
import { obtenerProductoPublico } from "@/lib/catalogoNube";
import { cn } from "@/lib/utils";

/**
 * Ficha pública de un producto.
 *
 * Misma lógica que el catálogo: Server Component, lectura fresca y 404 elegante
 * si el producto no existe, es de otro negocio o ya no está publicado. En
 * escritorio la foto ocupa el 56% y la información el 44%; en móvil la foto va
 * primero, a ancho completo.
 */

export const dynamic = "force-dynamic";

interface ProductoPageProps {
  params: Promise<{ slug: string; producto_id: string }>;
}

const leerProducto = cache(obtenerProductoPublico);

export async function generateMetadata({
  params,
}: ProductoPageProps): Promise<Metadata> {
  const { slug, producto_id } = await params;
  const datos = await leerProducto(slug, producto_id);

  if (!datos) {
    return {
      title: "Producto no disponible",
      robots: { index: false, follow: false },
    };
  }

  const { negocio, producto } = datos;
  const titulo = `${producto.nombre} · ${precioCatalogo(producto.precio_venta)} — ${negocio.nombre_negocio}`;
  const descripcion = `${precioCatalogo(producto.precio_venta)} · ${descripcionProducto(producto)}`;
  const imagen = imagenParaCompartir([
    producto.imagen_url,
    negocio.logo_url,
  ]);

  return {
    title: titulo,
    description: descripcion,
    alternates: {
      canonical: urlProducto(negocio.slug, producto.id),
    },
    openGraph: {
      title: titulo,
      description: descripcion,
      type: "website",
      siteName: negocio.nombre_negocio,
      locale: "es_AR",
      images: imagen
        ? [{ url: imagen, alt: producto.nombre }]
        : undefined,
    },
    twitter: {
      card: imagen ? "summary_large_image" : "summary",
      title: titulo,
      description: descripcion,
      images: imagen ? [imagen] : undefined,
    },
  };
}

export default async function ProductoPublicoPage({
  params,
}: ProductoPageProps) {
  const { slug, producto_id } = await params;
  const datos = await leerProducto(slug, producto_id);

  if (!datos) notFound();

  const { negocio, producto } = datos;
  const whatsapp = linkWhatsappProducto(negocio.telefono, producto.nombre);
  const disponibilidad = etiquetaDisponibilidad(producto.stock_actual);
  const agotado = producto.stock_actual <= 0;
  const categoria = categoriaVisible(producto);

  return (
    <article className="pb-4 sm:pb-6">
      <nav aria-label="Catálogo" className="border-b border-line pb-4">
        <Link
          href={urlCatalogo(negocio.slug)}
          className="focus-ring inline-flex min-h-[44px] items-center gap-3 rounded-md py-1 pr-2"
        >
          <LogoNegocio negocio={negocio} tamano={40} />
          <span className="min-w-0">
            <span className="eyebrow block">Catálogo</span>
            <span className="mt-0.5 block truncate font-display text-[1.0625rem] font-semibold leading-tight text-ink">
              {negocio.nombre_negocio}
            </span>
          </span>
        </Link>
      </nav>

      <div className="mt-6 grid gap-6 lg:mt-9 lg:grid-cols-[minmax(0,56fr)_minmax(0,44fr)] lg:items-start lg:gap-12">
        <ImagenProducto producto={producto} lazy={false} />

        <div className="lg:pt-1">
          <p className="eyebrow">{categoria}</p>
          <h1 className="mt-2 font-display text-display-sm text-ink">
            {producto.nombre}
          </h1>

          <p className="amount mt-4 text-[2.25rem] text-ink lg:text-[2.75rem]">
            {precioCatalogo(producto.precio_venta)}
          </p>

          {disponibilidad ? (
            <Badge
              stamp
              tilt
              tone={agotado ? "danger" : "amber"}
              className="mt-4"
            >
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

          <p className="mt-5 max-w-prose text-body text-ink-2">
            {descripcionProducto(producto)}
          </p>

          <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {whatsapp ? (
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: "primary", size: "md" }),
                  "w-full gap-2 sm:w-auto",
                )}
              >
                <MessageCircle
                  aria-hidden="true"
                  className="h-4 w-4"
                  strokeWidth={1.75}
                />
                Consultar por WhatsApp
              </a>
            ) : null}

            <Link
              href={urlCatalogo(negocio.slug)}
              className={cn(
                buttonVariants({ variant: "outline", size: "md" }),
                "w-full gap-2 sm:w-auto",
              )}
            >
              Ver todo el catálogo
              <ArrowRight
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.75}
              />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
