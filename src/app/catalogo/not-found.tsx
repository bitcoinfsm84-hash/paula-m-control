"use client";

import { usePathname } from "next/navigation";

import { BrandMark } from "@/components/layout/brand-mark";
import { BotonVolver } from "@/components/catalogo/boton-volver";

/**
 * 404 del catálogo público.
 *
 * La clienta llega acá desde un link de WhatsApp que ya no existe. El tono es
 * sobrio y humano; no hay stack traces, ni botón a la libreta privada, ni
 * formularios. La marca de la app queda discreta y el único camino es volver.
 *
 * Fase 45: se muestra el slug que se pidió (acotado y sin caracteres raros)
 * para que soporte pueda distinguir un link mal copiado de un negocio real.
 * Un fallo técnico ya no cae acá: la página muestra `ErrorCatalogo`.
 */

/** Slug visible a partir de `/catalogo/<slug>`, saneado y acotado. */
function slugSolicitado(pathname: string | null): string | null {
  if (!pathname) return null;
  const coincidencia = /^\/catalogo\/([^/?#]+)/i.exec(pathname);
  const crudo = coincidencia?.[1];
  if (!crudo) return null;

  let decodificado = crudo;
  try {
    decodificado = decodeURIComponent(crudo);
  } catch {
    // Un `%` roto se muestra tal cual, acotado más abajo.
  }

  // Sólo letras, números, punto, guion y guion bajo: React ya escapa el resto,
  // esto evita mostrar basura de un link manipulado.
  const limpio = decodificado.replace(/[^\p{L}\p{N}._-]/gu, "").slice(0, 60);
  return limpio || null;
}

export default function CatalogoNoEncontrado() {
  const slug = slugSolicitado(usePathname());

  return (
    <div className="flex min-h-[62vh] flex-col items-center justify-center py-10 text-center sm:py-14">
      <div className="flex items-center gap-2 text-ink-3">
        <BrandMark className="h-5 w-5 text-ink-3" />
        <span className="font-display text-sm font-semibold tracking-tight text-ink-2">
          Paula M control
        </span>
      </div>

      <p className="eyebrow mt-8">Catálogo</p>
      <h1 className="mt-3 max-w-xl font-display text-display-sm text-ink">
        Este catálogo no existe o ya no está disponible
      </h1>
      <p className="mt-3 max-w-md text-sm text-ink-2">
        Puede que el link esté incompleto o que la vidriera haya cambiado de
        dirección. Pedile a quien te lo compartió que te lo mande de nuevo.
      </p>

      {slug ? (
        <p className="mt-4 max-w-md text-xs text-ink-3">
          Buscamos:{" "}
          <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-ink-2">
            {slug}
          </span>
        </p>
      ) : null}

      <div className="mt-7">
        <BotonVolver />
      </div>
    </div>
  );
}
