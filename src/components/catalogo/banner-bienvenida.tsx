import type { NegocioCatalogo } from "@/lib/catalogo";
import type { OcasionEstacional } from "@/lib/calendarioEstacional";

/**
 * Franja de bienvenida del catálogo. Cálida, breve y sin competir con la
 * vidriera: nombre real del negocio + qué puede hacer la clienta.
 */
export function BannerBienvenida({
  negocio,
  ocasion,
}: {
  negocio: NegocioCatalogo;
  ocasion?: OcasionEstacional | null;
}) {
  return (
    <section
      aria-label={`Bienvenida a ${negocio.nombre_negocio}`}
      className="mb-3 overflow-hidden rounded-xl border border-accent/20 bg-accent-soft/35 px-3.5 py-3 sm:px-4 sm:py-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="eyebrow text-[9px]">BIENVENIDA</p>
          <h2 className="mt-0.5 font-display text-lg font-semibold leading-tight text-ink sm:text-xl">
            Bienvenida a {negocio.nombre_negocio}
          </h2>
          <p className="mt-1 max-w-prose text-xs leading-snug text-ink-2 sm:text-sm">
            Explorá el catálogo vivo, armá tu consulta y coordiná por WhatsApp.
          </p>
        </div>
        {ocasion ? (
          <span className="inline-flex w-fit shrink-0 items-center rounded-full border border-accent/30 bg-surface/70 px-2.5 py-1 text-[10px] font-semibold text-accent">
            {ocasion.etiqueta}
            {ocasion.diasRestantes === 0
              ? " · Es hoy"
              : ` · Faltan ${ocasion.diasRestantes} ${
                  ocasion.diasRestantes === 1 ? "día" : "días"
                }`}
          </span>
        ) : null}
      </div>
    </section>
  );
}
