"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { comportamientoScroll } from "./navegacion";

/**
 * Botón flotante para volver arriba en el catálogo.
 *
 * Aparece sólo después de bajar; en iOS/Android respeta el área segura y no
 * tapa la barra de "Tu consulta".
 */
export function BotonSubir({ tieneCarrito = false }: { tieneCarrito?: boolean }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const alScrollear = () => setVisible(window.scrollY > 480);
    alScrollear();
    window.addEventListener("scroll", alScrollear, { passive: true });
    return () => window.removeEventListener("scroll", alScrollear);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={() =>
        window.scrollTo({
          top: 0,
          behavior: comportamientoScroll(
            window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          ),
        })
      }
      aria-label="Volver arriba"
      title="Volver arriba"
      className="focus-ring fixed right-3 z-30 inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface/90 text-ink shadow-md backdrop-blur-md transition hover:bg-surface-2"
      style={{
        bottom: tieneCarrito
          ? "calc(5.75rem + env(safe-area-inset-bottom))"
          : "calc(0.75rem + env(safe-area-inset-bottom))",
      }}
    >
      <ArrowUp aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
    </button>
  );
}
