import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { ArrowRight } from "lucide-react";

import { AccionesProducto } from "@/components/catalogo/acciones-producto";
import { LogoNegocio } from "@/components/catalogo/logo-negocio";
import { ZoomImagenProducto } from "@/components/catalogo/zoom-imagen-producto";
import {
  categoriaVisible,
  imagenParaCompartir,
} from "@/components/catalogo/helpers";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  descripcionProducto,
  etiquetaDisponibilidad,
  esUuidProducto,
  normalizarReferido,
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
  params: Promise<{ slug: string; producto_slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const leerProducto = cache(obtenerProductoPublico);

export async function generateMetadata({
  params,
}: ProductoPageProps): Promise<Metadata> {
  const { slug, producto_slug } = await params;
  const datos = await leerProducto(slug, producto_slug);

  if (!datos) {
    return {
      title: "Producto no disponible",
      robots: { index: false, follow: false },
    };
  }

  const { negocio, producto } = datos;
  const titulo = `${producto.nombre} · ${precioCatalogo(producto.precio_venta)} — ${negocio.nombre_negocio}`;
  const codigo = producto.codigo?.trim();
  const descripcion = `${precioCatalogo(producto.precio_venta)}${
    codigo ? ` · Código ${codigo}` : ""
  } · ${descripcionProducto(producto)}`;
  const imagen = imagenParaCompartir([
    producto.imagen_url,
    negocio.logo_url,
  ]);

  return {
    title: titulo,
    description: descripcion,
    alternates: {
      canonical: urlProducto(negocio.slug, producto.slug ?? producto.id),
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
  searchParams,
}: ProductoPageProps) {
  const { slug, producto_slug } = await params;
  const consulta = await searchParams;
  const referido = normalizarReferido(
    typeof consulta.ref === "string" ? consulta.ref : null,
  );
  const datos = await leerProducto(slug, producto_slug);

  if (!datos) notFound();

  // Compatibilidad SEO: una URL vieja con UUID redirige permanente a su slug.
  if (esUuidProducto(producto_slug) && datos.producto.slug) {
    permanentRedirect(
      urlProducto(datos.negocio.slug, datos.producto.slug, referido),
    );
  }

  const { negocio, producto } = datos;
  const disponibilidad = etiquetaDisponibilidad(producto.stock_actual);
  const categoria = categoriaVisible(producto);
  const codigo = producto.codigo?.trim();
  const urlVolver = referido
    ? `${urlCatalogo(negocio.slug)}?ref=${encodeURIComponent(referido)}`
    : urlCatalogo(negocio.slug);

  return (
    <article className="pb-4 sm:pb-6">
      <nav aria-label="Catálogo" className="border-b border-line pb-4">
        <Link
          href={urlVolver}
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
        <ZoomImagenProducto producto={producto} />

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
            <p className="mt-3 text-sm text-ink-3">
              Código:{" "}
              <span className="font-mono text-ink-2">{codigo}</span>
            </p>
          ) : null}

          <p className="mt-5 max-w-prose text-body text-ink-2">
            {descripcionProducto(producto)}
          </p>

          <div className="mt-7 space-y-3">
            <AccionesProducto
              negocio={negocio}
              producto={producto}
              referido={referido}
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
