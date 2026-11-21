"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatMoney } from "@/lib/format";
import {
  consultarFavoritosRanking,
  type FilaRankingFavoritos,
} from "@/lib/favoritosNube";

/**
 * Fase 60: "Lo más guardado en el catálogo".
 *
 * Es una señal de interés comercial (corazoncitos anónimos del público), NO es
 * venta, caja, balance ni comisión. Sólo la dueña puede ver el ranking.
 */
export function InteresCatalogo() {
  const [items, setItems] = useState<FilaRankingFavoritos[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let activo = true;
    setCargando(true);
    void consultarFavoritosRanking()
      .then((resultado) => {
        if (!activo) return;
        setCargando(false);
        if (!resultado.ok) {
          setError(resultado.error ?? "No pudimos cargar el ranking.");
          return;
        }
        setError("");
        setItems(resultado.items);
      })
      .catch(() => {
        if (!activo) return;
        setCargando(false);
        setError("No pudimos cargar el ranking.");
      });
    return () => {
      activo = false;
    };
  }, []);

  const total = items.reduce((suma, fila) => suma + fila.favoritos, 0);

  return (
    <div className="space-y-5">
      <div className="min-w-0">
        <h2 className="text-h3 text-ink">Interés del catálogo</h2>
        <p className="mt-1 text-sm text-ink-2">
          Lo que el público guarda en el catálogo. Es una señal de interés
          comercial, no una venta.
        </p>
      </div>

      <Card className="border-amber/40 bg-amber-soft/40">
        <div className="p-4 text-sm text-ink-2">
          <p className="font-semibold text-ink">Interés comercial anónimo</p>
          <p className="mt-1">
            Los guardados son anónimos y agregados (sin IP, cookies ni datos
            personales). <strong className="text-ink">No suman a ventas, caja,
            balance ni comisiones</strong>: sirven para decidir qué mostrar o
            reponer.
          </p>
        </div>
      </Card>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-danger/30 bg-danger-soft/40 px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      {cargando ? (
        <p className="text-sm text-ink-3">Cargando guardados…</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="Todavía no hay guardados"
          description="Cuando el público guarde productos del catálogo, vas a ver acá el ranking anónimo."
        />
      ) : (
        <Card>
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink">
              {items.length} producto{items.length === 1 ? "" : "s"} guardado
              {items.length === 1 ? "" : "s"}
            </p>
            <p className="text-sm text-ink-2 tabular">
              {total} guardado{total === 1 ? "" : "s"} en total
            </p>
          </div>
          <ul className="divide-y divide-line/60">
            {items.map((fila, indice) => (
              <li
                key={fila.productoId}
                className="flex items-center gap-3 px-4 py-3"
              >
                <span className="w-5 shrink-0 text-right font-mono text-xs text-ink-3">
                  {indice + 1}
                </span>
                {fila.imagenUrl ? (
                  <img
                    src={fila.imagenUrl}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    className="h-10 w-10 shrink-0 rounded-md border border-line object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-ink-3">
                    <Heart className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {fila.nombre}
                  </p>
                  <p className="truncate text-xs text-ink-3">
                    {fila.categoria ?? "Sin categoría"} ·{" "}
                    {formatMoney(fila.precioVenta)} · stock {fila.stock}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {!fila.activo ? <Badge tone="danger">Baja</Badge> : null}
                  {fila.oculto ? <Badge tone="neutral">Oculto</Badge> : null}
                  {fila.stock <= 0 ? <Badge tone="amber">Sin stock</Badge> : null}
                  <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft/60 px-2 py-1 text-xs font-bold text-danger tabular">
                    <Heart
                      aria-hidden="true"
                      className="h-3 w-3 fill-danger"
                    />
                    {fila.favoritos}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
