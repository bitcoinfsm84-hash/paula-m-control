"use client";

import { useEffect, useState, type MouseEvent } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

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
export function LandingNav({ landing }: { landing: LandingPublica }) {
  const [abierto, setAbierto] = useState(false);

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
              href={landing.catalogoUrl}
              className="focus-ring ml-1 rounded-md border border-line px-2.5 py-2 text-xs font-semibold text-accent transition-colors hover:bg-surface-2"
            >
              Catálogo
            </Link>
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
                href={landing.catalogoUrl}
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
