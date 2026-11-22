"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";

import {
  ID_BUSCADOR_CATALOGO,
  comportamientoScroll,
  mostrarBuscadorRapido,
} from "./navegacion";

/**
 * Acceso rápido al buscador mientras se recorre la grilla.
 * Sólo móvil, discreto y por encima del botón "Volver arriba".
 */
export function BotonBuscarRapido({
  tieneCarrito = false,
}: {
  tieneCarrito?: boolean;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const alScrollear = () => setVisible(mostrarBuscadorRapido(window.scrollY));
    alScrollear();
    window.addEventListener("scroll", alScrollear, { passive: true });
    return () => window.removeEventListener("scroll", alScrollear);
  }, []);

  if (!visible) return null;

  const buscar = () => {
    const input = document.getElementById(
      ID_BUSCADOR_CATALOGO,
    ) as HTMLInputElement | null;
    input?.scrollIntoView({
      behavior: comportamientoScroll(
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
      block: "center",
    });
    input?.focus({ preventScroll: true });
  };

  return (
    <button
      type="button"
      onClick={buscar}
      aria-label="Buscar en el catálogo"
      title="Buscar"
      className="focus-ring fixed right-3 z-30 inline-flex h-11 items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3 text-xs font-semibold text-ink shadow-md backdrop-blur-md transition hover:bg-surface-2 md:hidden"
      style={{
        bottom: tieneCarrito
          ? "calc(9.25rem + env(safe-area-inset-bottom))"
          : "calc(4rem + env(safe-area-inset-bottom))",
      }}
    >
      <Search aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
      Buscar
    </button>
  );
}
