import { Badge } from "@/components/ui/badge";
import {
  presentacionContador,
  type ContadorPro,
} from "@/lib/contadorPro";

/**
 * Franja pública de cupos para la landing.
 *
 * No renderiza nada si no hay contador. La presentación (sin "0 esta semana",
 * sin escasez falsa) viene de `presentacionContador`, que es pura y testeada.
 */
export function ContadorCupos({
  contador,
}: {
  contador: ContadorPro | null | undefined;
}) {
  const presentacion = presentacionContador(contador ?? null);
  if (!presentacion.mostrar) return null;

  const tieneEtiquetas = Boolean(presentacion.ritmo || presentacion.escasez);

  return (
    <div className="mt-6 rounded-lg border border-line bg-surface-2/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{presentacion.titulo}</p>
          <p className="mt-0.5 text-xs text-ink-2">{presentacion.detalle}</p>
          {presentacion.precioUsd ? (
            <p className="mt-0.5 text-xs text-ink-3">
              Referencia: USD {presentacion.precioUsd.toLocaleString("es-AR")}/mes
            </p>
          ) : null}
        </div>
        {tieneEtiquetas ? (
          <div className="flex flex-wrap gap-1.5">
            {presentacion.ritmo ? (
              <Badge tone="neutral">{presentacion.ritmo}</Badge>
            ) : null}
            {presentacion.escasez ? (
              <Badge tone="amber">{presentacion.escasez}</Badge>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
