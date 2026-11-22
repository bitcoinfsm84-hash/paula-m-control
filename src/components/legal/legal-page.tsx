import Link from "next/link";
import type { ReactNode } from "react";

import { NOTA_LEGAL } from "@/lib/legal";

export interface SeccionLegal {
  titulo: string;
  parrafos: ReactNode[];
}

interface LegalPageProps {
  eyebrow: string;
  titulo: string;
  actualizado: string;
  intro: ReactNode;
  secciones: SeccionLegal[];
  volver?: string;
}

const ENLACES_LEGALES = [
  { href: "/terminos", label: "Términos y condiciones" },
  { href: "/privacidad", label: "Privacidad" },
  { href: "/cookies", label: "Cookies y almacenamiento" },
  { href: "/aviso-legal", label: "Aviso legal" },
] as const;

/**
 * Plantilla compartida por los cuatro documentos legales. Sin plugin de
 * tipografía: estilos explícitos para que se lea bien en móvil y escritorio.
 */
export function LegalPage({
  eyebrow,
  titulo,
  actualizado,
  intro,
  secciones,
  volver = "/",
}: LegalPageProps) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 pb-4">
      <div>
        <Link href={volver} className="text-sm font-medium text-accent hover:underline">
          ← Volver
        </Link>
        <p className="eyebrow mt-4">{eyebrow}</p>
        <h1 className="mt-1 font-display text-display-sm text-ink">{titulo}</h1>
        <p className="mt-2 text-sm text-ink-3">Última actualización: {actualizado}</p>
      </div>

      <div className="surface surface-pad space-y-4 break-words text-sm leading-relaxed text-ink-2">
        <div className="space-y-3">{intro}</div>

        <p className="rounded-lg border border-amber/30 bg-amber-soft/35 px-3 py-2.5 text-xs leading-relaxed text-ink-2">
          {NOTA_LEGAL}
        </p>

        {secciones.map((seccion, indice) => (
          <section key={seccion.titulo} className="space-y-2 border-t border-line pt-4">
            <h2 className="font-display text-title text-ink">
              {indice + 1}. {seccion.titulo}
            </h2>
            {seccion.parrafos.map((parrafo, i) => (
              <p key={i}>{parrafo}</p>
            ))}
          </section>
        ))}
      </div>

      <nav
        aria-label="Documentos legales"
        className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-xs text-ink-3"
      >
        {ENLACES_LEGALES.map((enlace, indice) => (
          <span key={enlace.href} className="inline-flex items-center gap-x-2">
            {indice > 0 ? <span aria-hidden="true">·</span> : null}
            <Link href={enlace.href} className="hover:text-ink hover:underline">
              {enlace.label}
            </Link>
          </span>
        ))}
      </nav>
    </div>
  );
}
