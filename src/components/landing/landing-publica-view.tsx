import Link from "next/link";
import type { CSSProperties } from "react";
import {
  Clock,
  Instagram,
  MapPin,
  MessageCircle,
  Store,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  descripcionLanding,
  linkWhatsappLanding,
  linkWhatsappProductoLanding,
  urlFacebook,
  urlInstagram,
  type LandingPublica,
  type ProductoLanding,
} from "@/lib/landing";
import { inicialesNegocio, preciosProducto, precioCatalogo } from "@/lib/catalogo";
import {
  cssVarsTemaLanding,
  normalizarDisenoLanding,
} from "@/lib/landingTemas";
import { cn } from "@/lib/utils";

export interface LandingPublicaViewProps {
  landing: LandingPublica;
  /** En el backoffice desactiva enlaces que salen de la vista previa. */
  preview?: boolean;
  className?: string;
}

function ProductoDestacado({
  producto,
  telefono,
  nombreComercio,
  preview = false,
}: {
  producto: ProductoLanding;
  telefono: string | null;
  nombreComercio: string;
  preview?: boolean;
}) {
  const precios = preciosProducto(producto);
  const whatsapp = linkWhatsappProductoLanding(telefono, producto.nombre);

  return (
    <article className="surface overflow-hidden">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-2">
        {producto.imagen_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={producto.imagen_url}
            alt={producto.nombre}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-2xl font-display text-ink-3">
            {inicialesNegocio(producto.nombre)}
          </div>
        )}
        {precios.oferta ? (
          <Badge tone="amber" stamp className="absolute left-2 top-2">
            Oferta
          </Badge>
        ) : null}
      </div>
      <div className="space-y-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-sm font-semibold text-ink">
            {producto.nombre}
          </h3>
          {producto.categoria ? (
            <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-ink-3">
              {producto.categoria}
            </span>
          ) : null}
        </div>
        <p className="amount tabular text-h2 text-ink">
          {precioCatalogo(precios.contadoVigente)}
        </p>
        {precios.resumenCuotas ? (
          <p className="text-xs text-ink-3">en cuotas {precios.resumenCuotas}</p>
        ) : null}
        {whatsapp ? (
          <a
            href={preview ? undefined : whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="focus-ring mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs font-semibold text-accent hover:bg-surface-2"
            aria-label={`Consultar por ${producto.nombre} a ${nombreComercio}`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Consultar
          </a>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Vista pública de la landing del comercio.
 *
 * La comparten la ruta `/[slug]` (datos reales del servidor) y la vista previa
 * del backoffice (mismos datos, dentro de un panel). Es un componente puro: sin
 * estado ni APIs del navegador.
 */
export function LandingPublicaView({
  landing,
  preview = false,
  className,
}: LandingPublicaViewProps) {
  const whatsapp = linkWhatsappLanding(
    landing.whatsapp || landing.telefono,
    landing.nombreNegocio,
  );
  const instagram = urlInstagram(landing.instagram || landing.instagramUrl);
  const facebook = urlFacebook(landing.facebook);
  const portada = landing.portadaUrl;
  const descripcion = descripcionLanding(
    landing.nombreNegocio,
    landing.descripcion,
  );
  const diseno = normalizarDisenoLanding(landing.diseno);
  const estiloTema = cssVarsTemaLanding(landing.tema) as CSSProperties;

  return (
    <div
      style={estiloTema}
      data-diseno={diseno}
      className={cn("surface overflow-hidden", className)}
    >
      {/* Portada */}
      <div
        className={cn(
          "relative w-full overflow-hidden bg-surface-2",
          diseno === "editorial"
            ? "min-h-[280px] sm:min-h-[380px]"
            : diseno === "minimal"
              ? "min-h-[190px] sm:min-h-[230px]"
              : "min-h-[220px] sm:min-h-[280px]",
        )}
      >
        {portada ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={portada}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgb(var(--accent-soft)),transparent_55%),radial-gradient(circle_at_85%_10%,rgb(var(--amber-soft)),transparent_45%)]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent" />

        <div className="relative flex min-h-[220px] flex-col justify-end gap-3 p-5 sm:min-h-[280px] sm:p-7">
          <div className="flex items-center gap-3">
            {landing.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={landing.logoUrl}
                alt={`Logo de ${landing.nombreNegocio}`}
                className="h-14 w-14 rounded-lg border border-white/30 bg-white object-cover"
              />
            ) : (
              <span className="grid h-14 w-14 place-items-center rounded-lg border border-white/30 bg-white/15 font-display text-lg font-semibold text-white backdrop-blur-sm">
                {inicialesNegocio(landing.nombreNegocio)}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/75">
                Bienvenido
              </p>
              <h1
                className={cn(
                  "truncate font-display font-semibold text-white",
                  diseno === "editorial"
                    ? "text-3xl sm:text-4xl"
                    : "text-2xl sm:text-3xl",
                )}
              >
                {landing.nombreNegocio}
              </h1>
            </div>
          </div>

          <p className="max-w-prose text-sm leading-relaxed text-white/90">
            {descripcion}
          </p>

          <div className="flex flex-wrap gap-2 pt-1">
            {whatsapp ? (
              <a
                href={preview ? undefined : whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-surface transition-colors hover:bg-accent-ink"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                Consultar por WhatsApp
              </a>
            ) : null}
            {!preview ? (
              <Link
                href={landing.catalogoUrl}
                className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-md border border-white/40 bg-white/10 px-4 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                <Store className="h-4 w-4" aria-hidden="true" />
                Ver catálogo completo
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      {/* Información */}
      <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-accent">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">
              Horarios
            </p>
            <p className="text-sm text-ink-2">
              {landing.horarios || "Consultanos por WhatsApp."}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-accent">
            <MapPin className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">
              Dirección
            </p>
            <p className="text-sm text-ink-2">
              {landing.direccion || "Consultanos por WhatsApp."}
            </p>
            {landing.mapaUrl && !preview ? (
              <a
                href={landing.mapaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="focus-ring mt-1 inline-block text-sm font-semibold text-accent underline-offset-4 hover:underline"
              >
                Ver en el mapa
              </a>
            ) : null}
          </div>
        </div>

        {instagram || facebook ? (
          <div className="flex items-start gap-3 sm:col-span-2">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-accent">
              <Instagram className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-3">
                Redes
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {instagram ? (
                  <a
                    href={preview ? undefined : instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    Instagram
                  </a>
                ) : null}
                {facebook ? (
                  <a
                    href={preview ? undefined : facebook}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    Facebook
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Productos destacados */}
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Destacados</p>
            <h2 className="mt-1 font-display text-xl text-ink">
              Productos de la tienda
            </h2>
          </div>
          {!preview ? (
            <Link
              href={landing.catalogoUrl}
              className="focus-ring text-sm font-semibold text-accent underline-offset-4 hover:underline"
            >
              Ver todo
            </Link>
          ) : null}
        </div>

        {landing.productos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-ink-2">
            Todavía no elegiste productos destacados. Podés hacerlo desde Mi
            Página Web.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {landing.productos.map((producto) => (
              <ProductoDestacado
                key={producto.id}
                producto={producto}
                telefono={landing.whatsapp || landing.telefono}
                nombreComercio={landing.nombreNegocio}
                preview={preview}
              />
            ))}
          </div>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-ink-3 sm:px-5">
        <span>
          © {new Date().getFullYear()} {landing.nombreNegocio}
        </span>
        <Link
          href="/inicio"
          className="focus-ring font-semibold text-accent underline-offset-4 hover:underline"
        >
          Hecho con GADU Control
        </Link>
      </footer>
    </div>
  );
}
