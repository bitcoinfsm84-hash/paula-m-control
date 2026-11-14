import Link from "next/link";
import type { ReactNode } from "react";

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

/**
 * Plantilla compartida por Términos y Aviso legal. Sin plugin de tipografía:
 * estilos explícitos para que se lea bien en móvil y escritorio.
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

      <div className="surface surface-pad space-y-4 text-sm leading-relaxed text-ink-2">
        <div className="space-y-3">{intro}</div>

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

      <p className="text-center text-xs text-ink-3">
        <Link href="/terminos" className="hover:underline">
          Términos y condiciones
        </Link>
        {" · "}
        <Link href="/aviso-legal" className="hover:underline">
          Aviso legal y privacidad
        </Link>
      </p>
    </div>
  );
}
