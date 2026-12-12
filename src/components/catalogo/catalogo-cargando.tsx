/**
 * Esqueleto de carga del catálogo público.
 *
 * Reemplaza el splash genérico de la app para que una clienta que abre
 * `/catalogo/[slug]` desde WhatsApp vea la forma del catálogo, no el logo de
 * GADU Control. No consulta datos ni monta providers.
 */
export function CatalogoCargando({
  producto = false,
}: {
  producto?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={producto ? "Cargando producto" : "Cargando catálogo"}
      className="min-h-[60vh] animate-pulse"
    >
      <div className="h-4 w-32 rounded bg-ink/10" />
      <div className="mt-4 h-24 rounded-2xl bg-ink/10 sm:h-28" />

      {producto ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,56fr)_minmax(0,44fr)]">
          <div className="aspect-[4/5] rounded-2xl bg-ink/10" />
          <div className="space-y-3">
            <div className="h-3 w-24 rounded bg-ink/10" />
            <div className="h-8 w-4/5 rounded bg-ink/10" />
            <div className="h-6 w-32 rounded bg-ink/10" />
            <div className="h-12 w-full rounded-xl bg-ink/10" />
            <div className="h-12 w-full rounded-xl bg-ink/10" />
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, indice) => (
            <div
              key={indice}
              className="overflow-hidden rounded-xl border border-line bg-surface"
            >
              <div className="aspect-square bg-ink/10" />
              <div className="space-y-2 p-3">
                <div className="h-3 w-4/5 rounded bg-ink/10" />
                <div className="h-4 w-1/2 rounded bg-ink/10" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
