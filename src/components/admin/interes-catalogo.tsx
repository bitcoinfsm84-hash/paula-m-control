"use client";

import { useEffect, useState } from "react";
import { Heart, Search } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatDateShort, formatMoney } from "@/lib/format";
import {
  consultarFavoritosRanking,
  type FilaRankingFavoritos,
} from "@/lib/favoritosNube";
import {
  consultarRadarBusquedas,
  consultarRadarStockQuieto,
} from "@/lib/radarNube";
import type { BusquedaRadar, ProductoStockQuieto } from "@/lib/radar";
import {
  normalizarOpcionesSondeo,
  porcentajeSondeo,
  type SondeoPublico,
} from "@/lib/sondeos";
import {
  cerrarSondeo,
  consultarSondeoActivo,
  guardarSondeo,
} from "@/lib/sondeosNube";
import { TesteoAdminCard } from "./testeo-admin";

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
  // F3a: radar de demanda.
  const [busquedas, setBusquedas] = useState<BusquedaRadar[]>([]);
  const [stockQuieto, setStockQuieto] = useState<ProductoStockQuieto[]>([]);
  const [cargandoRadar, setCargandoRadar] = useState(true);
  const [errorRadar, setErrorRadar] = useState("");
  // F3b: sondeo de demanda.
  const { negocio } = useAcceso();
  const { toast } = useToast();
  const [sondeo, setSondeo] = useState<SondeoPublico | null>(null);
  const [preguntaSondeo, setPreguntaSondeo] = useState("");
  const [opcionesSondeo, setOpcionesSondeo] = useState("");
  const [guardandoSondeo, setGuardandoSondeo] = useState(false);
  const [errorSondeo, setErrorSondeo] = useState("");

  useEffect(() => {
    let activo = true;
    if (!negocio?.slug) return;
    void consultarSondeoActivo(negocio.slug).then((resultado) => {
      if (!activo) return;
      setSondeo(resultado.estado === "ok" ? resultado.sondeo : null);
    });
    return () => {
      activo = false;
    };
  }, [negocio?.slug]);

  const publicarSondeo = async () => {
    if (!negocio?.id) return;
    const opciones = normalizarOpcionesSondeo(opcionesSondeo);
    if (preguntaSondeo.trim().length < 5) {
      setErrorSondeo("Escribí una pregunta de al menos 5 caracteres.");
      return;
    }
    if (opciones.length < 2) {
      setErrorSondeo("Agregá al menos 2 opciones (separadas por coma).");
      return;
    }

    setGuardandoSondeo(true);
    setErrorSondeo("");
    const resultado = await guardarSondeo({
      negocioId: negocio.id,
      pregunta: preguntaSondeo.trim(),
      opciones,
      activo: true,
    });
    setGuardandoSondeo(false);

    if (!resultado.ok) {
      setErrorSondeo(resultado.error ?? "No pudimos publicar el sondeo.");
      return;
    }
    setPreguntaSondeo("");
    setOpcionesSondeo("");
    toast({ title: "Sondeo publicado", tone: "success" });
    if (negocio.slug) {
      const activo = await consultarSondeoActivo(negocio.slug);
      setSondeo(activo.estado === "ok" ? activo.sondeo : null);
    }
  };

  const terminarSondeo = async () => {
    if (!sondeo || !negocio?.id) return;
    setGuardandoSondeo(true);
    const resultado = await cerrarSondeo(sondeo.id, negocio.id);
    setGuardandoSondeo(false);
    if (!resultado.ok) {
      toast({
        title: "No pudimos cerrar el sondeo",
        description: resultado.error,
        tone: "error",
      });
      return;
    }
    setSondeo(null);
    toast({ title: "Sondeo cerrado", tone: "success" });
  };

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

  // F3a: búsquedas sin resultado + stock quieto (sólo dueña).
  useEffect(() => {
    let activo = true;
    setCargandoRadar(true);
    void Promise.all([
      consultarRadarBusquedas(),
      consultarRadarStockQuieto(45),
    ])
      .then(([radarBusquedas, radarStock]) => {
        if (!activo) return;
        setCargandoRadar(false);
        if (radarBusquedas.ok) setBusquedas(radarBusquedas.items);
        if (radarStock.ok) setStockQuieto(radarStock.items);
        if (!radarBusquedas.ok) {
          setErrorRadar(radarBusquedas.error ?? "No pudimos cargar el radar.");
        } else if (!radarStock.ok) {
          setErrorRadar(radarStock.error ?? "No pudimos cargar el stock quieto.");
        } else {
          setErrorRadar("");
        }
      })
      .catch(() => {
        if (!activo) return;
        setCargandoRadar(false);
        setErrorRadar("No pudimos cargar el radar.");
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

      {/* F3a: radar de demanda (búsquedas sin resultado + stock quieto). */}
      <section className="space-y-3 border-t border-line pt-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-h3 text-ink">Radar de demanda</h3>
            <p className="mt-1 text-sm text-ink-2">
              Señales para decidir qué traer o mover. Tampoco es venta, caja,
              balance ni comisión.
            </p>
          </div>
          <Search
            className="mt-1 h-5 w-5 shrink-0 text-ink-3"
            aria-hidden="true"
          />
        </div>

        {cargandoRadar ? (
          <p className="text-sm text-ink-3">Cargando radar…</p>
        ) : errorRadar ? (
          <p className="rounded-md border border-line bg-surface-2/60 px-3 py-2 text-sm text-ink-2">
            {errorRadar} (verificá que la Fase 61 esté aplicada en Supabase).
          </p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <div className="border-b border-line px-4 py-3">
                <p className="text-sm font-semibold text-ink">
                  Búsquedas sin resultado
                </p>
                <p className="text-xs text-ink-3">Top 20 acumulado</p>
              </div>
              {busquedas.length === 0 ? (
                <p className="px-4 py-4 text-sm text-ink-2">
                  Nadie buscó algo que no tengas (o todavía no hay datos).
                </p>
              ) : (
                <ul className="divide-y divide-line/60">
                  {busquedas.map((fila) => (
                    <li
                      key={fila.texto}
                      className="flex items-center justify-between gap-2 px-4 py-2.5"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm text-ink">
                        “{fila.texto}”
                      </span>
                      <span className="shrink-0 text-xs text-ink-3">
                        {fila.ultimaVez ? formatDateShort(fila.ultimaVez) : ""}
                      </span>
                      <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold text-ink-2 tabular">
                        {fila.veces}×
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <div className="border-b border-line px-4 py-3">
                <p className="text-sm font-semibold text-ink">
                  Stock quieto (45 días)
                </p>
                <p className="text-xs text-ink-3">
                  Con stock y sin ventas en los últimos 45 días
                </p>
              </div>
              {stockQuieto.length === 0 ? (
                <p className="px-4 py-4 text-sm text-ink-2">
                  Todo lo que tenés con stock se movió en los últimos 45 días.
                </p>
              ) : (
                <ul className="divide-y divide-line/60">
                  {stockQuieto.map((fila) => (
                    <li
                      key={fila.productoId}
                      className="flex items-center justify-between gap-2 px-4 py-2.5"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-ink">
                          {fila.nombre}
                        </span>
                        <span className="block truncate text-xs text-ink-3">
                          {fila.categoria ?? "Sin categoría"} ·{" "}
                          {formatMoney(fila.precioVenta)}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-amber-soft/70 px-2 py-0.5 text-xs font-bold text-amber tabular">
                        {fila.stock} u.
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )}
      </section>

      {/* F3b: sondeos de demanda antes de comprar stock. */}
      <section className="space-y-3 border-t border-line pt-5">
        <div>
          <h3 className="text-h3 text-ink">¿Qué traer?</h3>
          <p className="mt-1 text-sm text-ink-2">
            Preguntale al público antes de comprar stock nuevo. Los votos son
            anónimos y agregados; no son ventas.
          </p>
        </div>

        {sondeo ? (
          <Card>
            <div className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold text-ink">{sondeo.pregunta}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void terminarSondeo()}
                  disabled={guardandoSondeo}
                >
                  Cerrar sondeo
                </Button>
              </div>
              <ul className="space-y-2">
                {sondeo.opciones.map((opcion) => {
                  const porcentaje = porcentajeSondeo(opcion.votos, sondeo.total);
                  return (
                    <li
                      key={opcion.texto}
                      className="relative overflow-hidden rounded-md border border-line bg-surface-2/50"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 bg-accent-soft"
                        style={{ width: `${porcentaje}%` }}
                      />
                      <span className="relative flex items-center justify-between gap-2 px-3 py-2 text-sm">
                        <span className="min-w-0 truncate text-ink">
                          {opcion.texto}
                        </span>
                        <span className="shrink-0 text-xs font-semibold text-ink-2 tabular">
                          {porcentaje}% · {opcion.votos}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-ink-3">
                {sondeo.total} voto{sondeo.total === 1 ? "" : "s"} en total.
              </p>
            </div>
          </Card>
        ) : null}

        <TesteoAdminCard />

        <Card>
          <div className="space-y-3 p-4">
            <Field label="Pregunta" htmlFor="sondeo-pregunta">
              <Input
                id="sondeo-pregunta"
                value={preguntaSondeo}
                onChange={(evento) => setPreguntaSondeo(evento.target.value)}
                placeholder="Ej. ¿Qué color querés que traiga?"
                maxLength={200}
              />
            </Field>
            <Field
              label="Opciones"
              htmlFor="sondeo-opciones"
              hint="Separá con comas (2 a 6 opciones)."
            >
              <Input
                id="sondeo-opciones"
                value={opcionesSondeo}
                onChange={(evento) => setOpcionesSondeo(evento.target.value)}
                placeholder="Ej. Negro, Beige, Rosa"
                maxLength={300}
              />
            </Field>
            {errorSondeo ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {errorSondeo}
              </p>
            ) : null}
            <Button
              type="button"
              onClick={() => void publicarSondeo()}
              loading={guardandoSondeo}
            >
              {sondeo ? "Reemplazar sondeo" : "Publicar sondeo"}
            </Button>
          </div>
        </Card>
      </section>
    </div>
  );
}
