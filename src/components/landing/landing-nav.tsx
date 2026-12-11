"use client";

import { useEffect, useState, type MouseEvent } from "react";
import Link from "next/link";
import { CalendarDays, Menu, X } from "lucide-react";

import { inicialesNegocio } from "@/lib/catalogo";
import type { LandingPublica } from "@/lib/landing";
import { cn } from "@/lib/utils";

const SECCIONES = [
  { href: "#inicio", label: "Inicio" },
  { href: "#quienes-somos", label: "Quiénes somos" },
  { href: "#servicios", label: "Servicios" },
  { href: "#contacto", label: "Contacto" },
] as const;

/**
 * Cabecera fija de la landing con navegación por secciones.
 * No hace consultas: todo sale de `landing`.
 */
export function LandingNav({
  landing,
  preview = false,
  catalogoUrl,
  urlTurnos,
}: {
  landing: LandingPublica;
  preview?: boolean;
  /** Catálogo interno ya marcado con el origen de la visita. */
  catalogoUrl?: string | null;
  /** URL de GADU Turnos ya marcada con origen; undefined = usar la del landing. */
  urlTurnos?: string | null;
}) {
  const [abierto, setAbierto] = useState(false);
  // Fallback para previews/uso directo; la landing pública siempre pasa la URL
  // ya marcada con `origen=control` (null si no hay agenda válida).
  const hrefTurnos =
    urlTurnos === undefined ? landing.urlTurnos : urlTurnos;
  const hrefCatalogo = catalogoUrl ?? landing.catalogoUrl;

  useEffect(() => {
    if (!abierto) return;
    const alEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAbierto(false);
    };
    document.addEventListener("keydown", alEscape);
    return () => document.removeEventListener("keydown", alEscape);
  }, [abierto]);

  const irASeccion = (
    evento: MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    evento.preventDefault();
    setAbierto(false);
    const destino = document.querySelector(href);
    destino?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const marca = (
    <a
      href="#inicio"
      onClick={(evento) => irASeccion(evento, "#inicio")}
      className="focus-ring flex min-w-0 items-center gap-2 rounded-md"
      aria-label={`${landing.nombreNegocio}, ir al inicio de la página`}
    >
      {landing.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={landing.logoUrl}
          alt=""
          className="h-9 w-9 shrink-0 rounded-md border border-line bg-surface object-cover"
        />
      ) : (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-surface text-xs font-display font-semibold text-ink">
          {inicialesNegocio(landing.nombreNegocio)}
        </span>
      )}
      <span className="min-w-0 truncate font-display text-base font-semibold text-ink">
        {landing.nombreNegocio}
      </span>
    </a>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/90 backdrop-blur-lg">
      <div className="mx-auto flex min-h-[56px] w-full max-w-content items-center gap-3 px-4 sm:px-6">
        {marca}

        <nav
          aria-label="Secciones de la página"
          className="ml-auto hidden items-center gap-1 md:flex"
        >
          {SECCIONES.map((seccion) => (
            <a
              key={seccion.href}
              href={seccion.href}
              onClick={(evento) => irASeccion(evento, seccion.href)}
              className="focus-ring rounded-md px-2.5 py-2 text-xs font-semibold text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {seccion.label}
            </a>
          ))}
          {landing.productos.length > 0 ? (
            <Link
              href={hrefCatalogo}
              className="focus-ring ml-1 rounded-md border border-line px-2.5 py-2 text-xs font-semibold text-accent transition-colors hover:bg-surface-2"
            >
              Catálogo
            </Link>
          ) : null}
          {/* Fase 109: reserva de GADU Turnos como CTA persistente. Sólo en
              escritorio ancho (lg) para no apretar la barra en tablet; en
              pantallas chicas vive en el menú hamburguesa. */}
          {hrefTurnos ? (
            preview ? (
              <span className="ml-1 hidden cursor-not-allowed items-center gap-1.5 rounded-md border border-line px-2.5 py-2 text-xs font-semibold text-ink-3 lg:inline-flex">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                Reservar turno
              </span>
            ) : (
              <a
                href={hrefTurnos}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Reservar turno (se abre en una pestaña nueva)"
                className="focus-ring ml-1 hidden items-center gap-1.5 rounded-md bg-accent px-2.5 py-2 text-xs font-semibold text-surface transition-colors hover:bg-accent-ink lg:inline-flex"
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                Reservar turno
              </a>
            )
          ) : null}
        </nav>

        <button
          type="button"
          aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={abierto}
          aria-controls="landing-menu-movil"
          onClick={() => setAbierto((actual) => !actual)}
          className="focus-ring ml-auto inline-flex h-10 w-10 items-center justify-center rounded-md border border-line bg-surface text-ink-2 md:hidden"
        >
          {abierto ? (
            <X className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Menu className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {abierto ? (
        <nav
          id="landing-menu-movil"
          aria-label="Secciones de la página"
          className="border-t border-line bg-paper px-4 py-2 md:hidden"
        >
          <div className="flex flex-col">
            {hrefTurnos ? (
              preview ? (
                <span className="flex min-h-[44px] items-center gap-2 rounded-md px-2 text-sm font-semibold text-ink-3">
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  Reservar turno
                </span>
              ) : (
                <a
                  href={hrefTurnos}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setAbierto(false)}
                  className="focus-ring flex min-h-[44px] items-center gap-2 rounded-md px-2 text-sm font-semibold text-accent hover:bg-surface-2"
                >
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  Reservar turno
                </a>
              )
            ) : null}
            {SECCIONES.map((seccion) => (
              <a
                key={seccion.href}
                href={seccion.href}
                onClick={(evento) => irASeccion(evento, seccion.href)}
                className={cn(
                  "focus-ring flex min-h-[44px] items-center rounded-md px-2 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink",
                )}
              >
                {seccion.label}
              </a>
            ))}
            {landing.productos.length > 0 ? (
              <Link
                href={hrefCatalogo}
                onClick={() => setAbierto(false)}
                className="focus-ring flex min-h-[44px] items-center rounded-md px-2 text-sm font-semibold text-accent hover:bg-surface-2"
              >
                Ver catálogo
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
