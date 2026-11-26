import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { EncabezadoCatalogo } from "@/components/catalogo/encabezado-catalogo";
import { ErrorCatalogo } from "@/components/catalogo/error-catalogo";
import { SinProductos } from "@/components/catalogo/sin-productos";
import { TemaCatalogo } from "@/components/catalogo/tema-catalogo";
import { VidrieraCatalogo } from "@/components/catalogo/vidriera-catalogo";
import {
  descripcionCatalogo,
  imagenParaCompartir,
} from "@/components/catalogo/helpers";
import {
  esVendedorPublico,
  limpiarNombreVendedor,
  linkWhatsappNegocio,
  normalizarReferido,
  productosVisibles,
  referenciaInternaDe,
  urlCatalogo,
} from "@/lib/catalogo";
import { consultarCatalogoPublico } from "@/lib/catalogoNube";
import { consultarCombosPublicos } from "@/lib/combosNube";
import { consultarFavoritosTop } from "@/lib/favoritosNube";
import { consultarSondeoActivo } from "@/lib/sondeosNube";
import { consultarPromoActiva, consultarPromosActivas } from "@/lib/promoNube";
import { consultarTesteoActivo } from "@/lib/testeosNube";
import { EventosCatalogo } from "@/components/catalogo/EventosCatalogo";
import { obtenerDatosVendedor } from "@/lib/vendedoresNube";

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
// Sin caché de datos: los combos y el stock se ven al instante.
export const revalidate = 0;

interface CatalogoPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const leerCatalogo = cache(consultarCatalogoPublico);

export async function generateMetadata({
  params,
}: CatalogoPageProps): Promise<Metadata> {
  const { slug } = await params;
  const estado = await leerCatalogo(slug);

  if (estado.estado !== "ok") {
    // Ni un catálogo inexistente ni un error de carga deben indexarse ni
    // mostrarse lindo al compartirlos: el link no tiene contenido.
    return {
      title: "Catálogo no disponible",
      robots: { index: false, follow: false },
    };
  }

  const { negocio, productos } = estado.datos;
  const visibles = productosVisibles(productos);
  const titulo = `${negocio.nombre_negocio} — Catálogo`;
  const descripcion = descripcionCatalogo(
    negocio.nombre_negocio,
    visibles.length,
    // Si no hay un WhatsApp válido, la metadata no promete ese canal.
    linkWhatsappNegocio(negocio.telefono, negocio.nombre_negocio) !== null,
  );
  const imagen = imagenParaCompartir(
    [negocio.logo_url, ...visibles.map((producto) => producto.imagen_url)],
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://paula-m-control-app.vercel.app",
  );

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
  searchParams,
}: CatalogoPageProps) {
  const { slug } = await params;
  const consulta = await searchParams;
  const referido = normalizarReferido(
    typeof consulta.ref === "string" ? consulta.ref : null,
  );
  // F2: link directo a un combo (`?combo=<slug>`); se valida en la vidriera.
  const comboInicial =
    typeof consulta.combo === "string"
      ? consulta.combo.trim().slice(0, 80) || null
      : null;
  const ocasionInicial =
    typeof consulta.ocasion === "string"
      ? consulta.ocasion.trim().toLowerCase().slice(0, 40) || null
      : null;
  const datos = await leerCatalogo(slug);

  // Fase 45: 404 sólo si el catálogo realmente no existe. Un fallo de la RPC
  // (columnas sin aplicar, red) se muestra como error, no como "no existe".
  if (datos.estado === "no_existe") notFound();
  if (datos.estado === "error") return <ErrorCatalogo />;

  const { negocio, productos } = datos.datos;
  const visibles = productosVisibles(productos);

  // Fase 51 / E1: si el link vino de una vendedora, se muestra su nombre en el
  // encabezado. La RPC valida que sea miembro activo del negocio; si no, null.
  // Fase 54: sólo la revendedora es pública; una empleada deja referencia
  // interna y el WhatsApp va al negocio.
  const vendedor = referido
    ? await obtenerDatosVendedor(negocio.slug, referido).catch((error) => {
        console.warn("[Catalogo] Error obteniendo datos de vendedor:", error);
        return null;
      })
    : null;
  const vendedorPublico = esVendedorPublico(vendedor?.rol);
  const vendedorNombre = vendedorPublico
    ? limpiarNombreVendedor(vendedor?.nombre)
    : null;
  const referenciaInterna = referenciaInternaDe(vendedor?.rol, vendedor?.nombre);

  // Fase 58: combos activos y disponibles (si la migración no está, no rompe).
  // Se pasa el catálogo visible y el negocio para un respaldo directo por si
  // la RPC pública no está disponible o el schema cache quedó viejo.
  let combos: any[] = [];
  try {
    const combosPublicos = await consultarCombosPublicos(
      negocio.slug,
      visibles,
      negocio.id,
    );
    combos = combosPublicos.estado === "ok" ? combosPublicos.combos : [];
  } catch (error) {
    console.warn("[Catalogo] Error obteniendo combos:", error);
    combos = [];
  }

  // F3b: sondeo de demanda activo (si la Fase 64 no está, no rompe).
  let sondeo: any = null;
  try {
    const sondeoPublico = await consultarSondeoActivo(negocio.slug);
    sondeo = sondeoPublico.estado === "ok" ? sondeoPublico.sondeo : null;
  } catch (error) {
    console.warn("[Catalogo] Error obteniendo sondeo:", error);
    sondeo = null;
  }

  // Fase 69: testeo orgánico de productos (si no está desplegado, no rompe).
  let testeo: any = null;
  try {
    const testeoPublico = await consultarTesteoActivo(negocio.slug);
    testeo = testeoPublico.estado === "ok" ? testeoPublico.testeo : null;
  } catch (error) {
    console.warn("[Catalogo] Error obteniendo testeo:", error);
    testeo = null;
  }

  // Fase 75: varias promos vigentes en simultáneo; fallback a la RPC anterior.
  let promos: any[] = [];
  try {
    const promosPublicas = await consultarPromosActivas(negocio.slug);
    promos = promosPublicas.estado === "ok" ? promosPublicas.promos : [];
    if (promosPublicas.estado === "no_sql") {
      const promoAnterior = await consultarPromoActiva(negocio.slug);
      promos =
        promoAnterior.estado === "ok" && promoAnterior.promo
          ? [promoAnterior.promo]
          : [];
    }
  } catch (error) {
    console.warn("[Catalogo] Error obteniendo promos:", error);
    promos = [];
  }

  // Fase 60: tira de "lo más guardado" (vacía si la migración no está).
  let favoritosTop: any[] = [];
  try {
    const favoritosPublicos = await consultarFavoritosTop(negocio.slug);
    favoritosTop =
      favoritosPublicos.estado === "ok" ? favoritosPublicos.productos : [];
  } catch (error) {
    console.warn("[Catalogo] Error obteniendo favoritos:", error);
    favoritosTop = [];
  }

  return (
    <TemaCatalogo tema={negocio.tema_catalogo} modoInicial={negocio.modo_catalogo} slug={negocio.slug}>
      <div className="pb-4 sm:pb-6">
      <EncabezadoCatalogo
        negocio={negocio}
        cantidadProductos={visibles.length}
        vendedorNombre={vendedorNombre}
      />

      {/* Eventos promocionales (solo si hay evento vigente) */}
      <EventosCatalogo
        negocioSlug={negocio.slug}
        maxItems={4}
        productosCatalogo={visibles}
      />

      {visibles.length === 0 ? (
        <SinProductos negocio={negocio} />
      ) : (
        <VidrieraCatalogo
          negocio={negocio}
          productos={visibles}
          referido={referido}
          vendedorTelefono={vendedorPublico ? vendedor?.telefono ?? null : null}
          vendedorNombre={vendedorNombre}
          referenciaInterna={referenciaInterna}
          combos={combos}
          favoritosTop={favoritosTop}
          comboInicial={comboInicial}
          ocasionInicial={ocasionInicial}
          sondeo={sondeo}
          testeo={testeo}
          promo={promos[0] ?? null}
          promos={promos}
        />
      )}
      </div>
    </TemaCatalogo>
  );
}
