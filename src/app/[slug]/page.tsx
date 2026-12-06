import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";

import { LogoGadu } from "@/components/layout/logo-gadu";
import { LandingPublicaView } from "@/components/landing/landing-publica-view";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { descripcionLanding, urlInstagram } from "@/lib/landing";
import { consultarLandingPublica } from "@/lib/landingNube";
import { MARCA, urlLandingComercio } from "@/lib/marca";
import { cn } from "@/lib/utils";

/**
 * Landing pública del comercio: `https://gaducontrol.vercel.app/<slug>`.
 *
 * Sólo se publica con Plan Pro (`landing_publica` valida en el servidor). En
 * Plan Gratis la ruta existe pero no muestra el contenido: invita a activar el
 * plan. La lectura usa la anon key y una RPC SECURITY DEFINER.
 */

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface LandingPageProps {
  params: Promise<{ slug: string }>;
}

const leerLanding = cache(consultarLandingPublica);

export async function generateMetadata({
  params,
}: LandingPageProps): Promise<Metadata> {
  const { slug } = await params;
  const estado = await leerLanding(slug);

  if (!estado.ok || !estado.landing) {
    return {
      title: "Página no disponible — GADU Control",
      robots: { index: false, follow: false },
    };
  }

  const landing = estado.landing;
  const descripcion = descripcionLanding(
    landing.nombreNegocio,
    landing.descripcion,
  );
  const imagen =
    [landing.portadaUrl, landing.logoUrl].find(
      (url) => /^https?:\/\//i.test(String(url ?? "")),
    ) || undefined;
  const canonical = urlLandingComercio(landing.slug) ?? undefined;

  return {
    title: `${landing.nombreNegocio} — GADU Control`,
    description: descripcion,
    alternates: canonical ? { canonical } : undefined,
    openGraph: {
      title: landing.nombreNegocio,
      description: descripcion,
      type: "website",
      siteName: landing.nombreNegocio,
      locale: "es_AR",
      images: imagen ? [{ url: imagen, alt: landing.nombreNegocio }] : undefined,
    },
    twitter: {
      card: imagen ? "summary_large_image" : "summary",
      title: landing.nombreNegocio,
      description: descripcion,
      images: imagen ? [imagen] : undefined,
    },
  };
}

function NoDisponible({ motivo }: { motivo?: string }) {
  const esNoPublicada = motivo === "no_publicada";
  const esInexistente = motivo === "no_existe" || motivo === "slug_invalido";

  return (
    <div className="flex min-h-[62vh] flex-col items-center justify-center py-10 text-center">
      <LogoGadu alt="GADU Control" className="h-10 w-auto" />

      <p className="eyebrow mt-8">Página web</p>
      <h1 className="mt-3 max-w-xl font-display text-display-sm text-ink">
        {esInexistente
          ? "No encontramos esta página"
          : esNoPublicada
            ? "Esta página todavía no está publicada"
            : "No pudimos cargar la página"}
      </h1>
      <p className="mt-3 max-w-md text-sm text-ink-2">
        {esInexistente
          ? "El link puede estar incompleto o haber cambiado. Pedile a quien te lo compartió que te lo mande de nuevo."
          : esNoPublicada
            ? "El comercio todavía no publicó su página web. Mientras tanto podés ver el catálogo desde el link que te compartieron."
            : "Fue un problema momentáneo de conexión. Probá de nuevo en unos segundos."}
      </p>

      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <Link
          href="/inicio"
          className={cn(buttonVariants({ variant: "outline" }), "gap-2")}
        >
          Conocé GADU Control
        </Link>
      </div>
    </div>
  );
}

export default async function LandingPage({ params }: LandingPageProps) {
  const { slug } = await params;
  const estado = await leerLanding(slug);

  if (!estado.ok || !estado.landing) {
    return <NoDisponible motivo={estado.motivo} />;
  }

  const landing = estado.landing;
  const instagram = urlInstagram(landing.instagram || landing.instagramUrl);

  return (
    <div className="py-4 sm:py-6">
      <LandingPublicaView
        landing={landing}
        mostrarQr
        modo={landing.modo}
        className="shadow-paper"
      />

      <Card tone="flat" className="mt-4">
        <div className="flex flex-col items-center gap-2 px-4 py-3 text-center text-xs text-ink-3 sm:flex-row sm:justify-between sm:text-left">
          <span>
            {landing.nombreNegocio} · página publicada con{" "}
            <Link
              href="/inicio"
              className="font-semibold text-accent underline-offset-4 hover:underline"
            >
              {MARCA.nombre}
            </Link>
          </span>
          {instagram ? (
            <a
              href={instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-accent underline-offset-4 hover:underline"
            >
              Instagram
            </a>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
