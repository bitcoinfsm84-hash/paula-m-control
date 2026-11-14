import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { EncabezadoCatalogo } from "@/components/catalogo/encabezado-catalogo";
import { SinProductos } from "@/components/catalogo/sin-productos";
import { TarjetaProducto } from "@/components/catalogo/tarjeta-producto";
import {
  descripcionCatalogo,
  imagenParaCompartir,
} from "@/components/catalogo/helpers";
import { linkWhatsappNegocio, urlCatalogo } from "@/lib/catalogo";
import { obtenerCatalogoPublico } from "@/lib/catalogoNube";

/**
 * Catálogo público de un negocio: la vidriera que se comparte por WhatsApp.
 *
 * Es un Server Component puro: no usa estado ni APIs del navegador. La clienta
 * entra sin cuenta, ve la colección y consulta por WhatsApp. La lectura se hace
 * en cada request (`force-dynamic`) porque el stock y los precios cambian desde
 * el panel privado.
 *
 * `cache` memoiza la lectura por request: `generateMetadata` y la página piden
 * el mismo catálogo y se golpea la RPC una sola vez.
 */

export const dynamic = "force-dynamic";

interface CatalogoPageProps {
  params: Promise<{ slug: string }>;
}

const leerCatalogo = cache(obtenerCatalogoPublico);

export async function generateMetadata({
  params,
}: CatalogoPageProps): Promise<Metadata> {
  const { slug } = await params;
  const datos = await leerCatalogo(slug);

  if (!datos) {
    // Un catálogo que no existe no debe indexarse ni mostrarse lindo al
    // compartirlo: la página igual muestra el 404 elegante.
    return {
      title: "Catálogo no disponible",
      robots: { index: false, follow: false },
    };
  }

  const { negocio, productos } = datos;
  const titulo = `${negocio.nombre_negocio} — Catálogo`;
  const descripcion = descripcionCatalogo(
    negocio.nombre_negocio,
    productos.length,
    // Si no hay un WhatsApp válido, la metadata no promete ese canal.
    linkWhatsappNegocio(negocio.telefono, negocio.nombre_negocio) !== null,
  );
  const imagen = imagenParaCompartir([
    negocio.logo_url,
    ...productos.map((producto) => producto.imagen_url),
  ]);

  return {
    title: titulo,
    description: descripcion,
    alternates: { canonical: urlCatalogo(negocio.slug) },
    openGraph: {
      title: titulo,
      description: descripcion,
      type: "website",
      siteName: negocio.nombre_negocio,
      locale: "es_AR",
      images: imagen
        ? [{ url: imagen, alt: `Catálogo de ${negocio.nombre_negocio}` }]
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

export default async function CatalogoPublicoPage({
  params,
}: CatalogoPageProps) {
  const { slug } = await params;
  const datos = await leerCatalogo(slug);

  if (!datos) notFound();

  const { negocio, productos } = datos;

  return (
    <div className="pb-4 sm:pb-6">
      <EncabezadoCatalogo
        negocio={negocio}
        cantidadProductos={productos.length}
      />

      {productos.length === 0 ? (
        <SinProductos negocio={negocio} />
      ) : (
        <section aria-labelledby="vidriera" className="mt-6 sm:mt-8">
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
            <h2 id="vidriera" className="eyebrow">
              Vidriera
            </h2>
            <p className="hidden text-xs text-ink-3 sm:block">
              Tocá un producto para ver el detalle
            </p>
          </div>

          <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-7 sm:mt-6 md:grid-cols-3 md:gap-x-4 md:gap-y-8 xl:grid-cols-4">
            {productos.map((producto) => (
              <li key={producto.id} className="min-w-0">
                <TarjetaProducto negocio={negocio} producto={producto} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
