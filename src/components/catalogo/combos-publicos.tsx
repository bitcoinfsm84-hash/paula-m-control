"use client";

import { ImagenConRespaldo } from "@/components/catalogo/imagen-con-respaldo";
import { initials, formatMoney } from "@/lib/format";
import {
  lineasDesdeCombo,
  totalCombo,
  type ComboCatalogo,
} from "@/lib/combos";
import type { ProductoCatalogo } from "@/lib/catalogo";

/**
 * Combos en la vidriera pública.
 *
 * Se muestra arriba de la grilla para que el visitante no tenga que recorrer
 * todo el catálogo. La portada y las miniaturas son 1:1.
 */
export function CombosPublicos({
  combos,
  visibles,
  onAbrir,
}: {
  combos: readonly ComboCatalogo[];
  visibles: readonly ProductoCatalogo[];
  onAbrir: (combo: ComboCatalogo) => void;
}) {
  if (combos.length === 0) return null;

  return (
    <section aria-labelledby="combos" className="mt-8 scroll-mt-24">
      <div className="flex items-end justify-between gap-3 border-b border-line pb-2">
        <div>
          <h2 id="combos" className="eyebrow">
            Combos
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Productos armados con descuento.
          </p>
        </div>
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-2">
          {combos.length === 1 ? "1 combo" : `${combos.length} combos`}
        </p>
      </div>

      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {combos.map((combo) => {
          const total = totalCombo(
            lineasDesdeCombo(combo, visibles),
            combo.descuento_pct,
          ).total;

          return (
            <li key={combo.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onAbrir(combo)}
                className="focus-ring flex w-full items-start gap-3 rounded-xl border border-line bg-surface p-3 text-left transition hover:border-line-strong"
              >
                <span className="relative flex aspect-square h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-2">
                  {combo.imagen_url ? (
                    <ImagenConRespaldo
                      src={combo.imagen_url}
                      alt=""
                      respaldo={initials(combo.nombre) || "PM"}
                      loading="lazy"
                      className="h-full w-full object-cover"
                      respaldoClassName="flex h-full w-full items-center justify-center font-display text-lg font-semibold text-ink-3"
                    />
                  ) : (
                    <span className="font-display text-lg font-semibold text-ink-3">
                      {initials(combo.nombre) || "PM"}
                    </span>
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-semibold text-ink">
                      {combo.nombre}
                    </span>
                    {combo.descuento_pct > 0 ? (
                      <span className="shrink-0 rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                        −{combo.descuento_pct}%
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-sm text-ink-2">
                    {combo.items.length} productos · desde {formatMoney(total)}
                  </span>
                  {combo.etiqueta ? (
                    <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-ink-3">
                      {combo.etiqueta}
                    </span>
                  ) : null}
                  <span className="mt-1 block text-sm font-semibold text-accent">
                    Ver combo →
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
