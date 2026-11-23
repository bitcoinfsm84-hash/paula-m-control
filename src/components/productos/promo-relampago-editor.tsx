"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Flame, ImageOff, Lock, Power, Plus, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { precioCatalogo, preciosProducto } from "@/lib/catalogo";
import { estaVisible } from "@/lib/producto";
import {
  apagarPromo,
  consultarPromosAdmin,
  eliminarPromo,
  guardarPromo,
} from "@/lib/promoNube";
import {
  calcularDescuentoPromo,
  fechaFinDesdeInicio,
  inicioColaSiguiente,
  mensajePromoSugerido,
  normalizarMensajePromo,
  puedeGestionarPromo,
  PROMO_DURACIONES_DIAS,
  PROMO_DURACION_DEFAULT,
  PROMO_MENSAJE_MAX,
  type PromoAdmin,
} from "@/lib/promoRelampago";
import type { Producto } from "@/types/models";

function fechaLegible(valor: string): string {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "";
  return fecha.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function estadoPromo(promo: PromoAdmin, ahora: number): string {
  if (!promo.activa) return "Apagada";
  if (new Date(promo.iniciaEn).getTime() > ahora) return "En cola";
  if (new Date(promo.terminaEn).getTime() <= ahora) return "Vencida";
  return "En curso";
}

/**
 * Cola de promociones relámpago. Cada alta se programa después de la última
 * promo activa; la RPC pública elige automáticamente la que corresponde.
 */
export function PromoRelampagoEditor({
  negocioId,
  productos,
  esAdmin,
}: {
  negocioId: string;
  productos: Producto[];
  esAdmin: boolean;
}) {
  const { toast } = useToast();
  const [promos, setPromos] = useState<PromoAdmin[]>([]);
  const [cargando, setCargando] = useState(true);
  const [noSql, setNoSql] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [apagandoId, setApagandoId] = useState<string | null>(null);
  const [productoId, setProductoId] = useState("");
  const [dias, setDias] = useState<number>(PROMO_DURACION_DEFAULT);
  const [mensaje, setMensaje] = useState("");
  const [mensajeAutomatico, setMensajeAutomatico] = useState(true);
  const [descuentoPorcentaje, setDescuentoPorcentaje] = useState("");
  const [precioPromocional, setPrecioPromocional] = useState("");
  const [simultanea, setSimultanea] = useState(false);
  const [error, setError] = useState("");
  const [aEliminar, setAEliminar] = useState<PromoAdmin | null>(null);
  const [eliminando, setEliminando] = useState(false);

  const elegibles = useMemo(
    () =>
      productos.filter(
        (producto) =>
          producto.activo && producto.stock_actual > 0 && estaVisible(producto),
      ),
    [productos],
  );

  const seleccionado = productos.find((producto) => producto.id === productoId);
  const precios = seleccionado ? preciosProducto(seleccionado) : null;
  const inicio = useMemo(
    () => (simultanea ? new Date().toISOString() : inicioColaSiguiente(promos)),
    [promos, simultanea],
  );
  const fin = fechaFinDesdeInicio(inicio, dias);
  const descuentoVista = calcularDescuentoPromo(
    seleccionado?.precio_venta ?? 0,
    Number(descuentoPorcentaje) || null,
    Number(precioPromocional) || null,
  );

  const cargar = useCallback(async () => {
    if (!esAdmin || !negocioId) return;
    setCargando(true);
    setError("");
    const estado = await consultarPromosAdmin(negocioId);
    setCargando(false);
    if (estado.estado === "no_sql") {
      setNoSql(true);
      return;
    }
    if (estado.estado === "error") {
      setError(estado.error);
      return;
    }
    setPromos(estado.promos);
    setProductoId((actual) => actual || elegibles[0]?.id || "");
  }, [elegibles, esAdmin, negocioId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!mensajeAutomatico) return;
    setMensaje(mensajePromoSugerido(dias));
  }, [dias, mensajeAutomatico]);

  if (!puedeGestionarPromo(esAdmin)) return null;

  const agregar = async () => {
    if (!productoId) {
      toast({
        title: "Elegí un producto",
        description: "La promo necesita un producto activo y con stock.",
        tone: "error",
      });
      return;
    }
    if (!elegibles.some((producto) => producto.id === productoId)) {
      toast({
        title: "Ese producto no se puede promocionar",
        description: "Revisá que esté visible, activo y con stock.",
        tone: "error",
      });
      return;
    }
    if (!descuentoVista) {
      toast({
        title: "Definí el descuento",
        description:
          "Ingresá un porcentaje o un precio promocional menor al precio de lista.",
        tone: "error",
      });
      return;
    }

    setGuardando(true);
    setError("");
    const ahora = Date.now();
    const orden =
      Math.max(0, ...promos.map((promo) => promo.orden)) + 1;
    const resultado = await guardarPromo({
      negocioId,
      productoId,
      iniciaEn: inicio,
      terminaEn: fin,
      mensaje: normalizarMensajePromo(mensaje, dias),
      activa: true,
      dias,
      orden,
      precioPromocional: descuentoVista.promocional,
      descuentoPorcentaje: descuentoVista.porcentaje,
      simultanea,
    });
    setGuardando(false);

    if (resultado.noSql) {
      setNoSql(true);
      return;
    }
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos guardar la promoción.");
      return;
    }

    const enCola = new Date(inicio).getTime() > ahora + 1000;
    toast({
      title: enCola ? "Promo agregada a la cola" : "Promoción publicada",
      description: enCola
        ? `Empieza el ${fechaLegible(inicio)}.`
        : "Ya se muestra en la vidriera.",
      tone: "success",
    });
    setMensajeAutomatico(true);
    await cargar();
  };

  const apagar = async (promo: PromoAdmin) => {
    setApagandoId(promo.id);
    const resultado = await apagarPromo(promo.id);
    setApagandoId(null);
    if (resultado.noSql) {
      setNoSql(true);
      return;
    }
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos apagar la promoción.");
      return;
    }
    await cargar();
    toast({ title: "Promoción apagada", tone: "success" });
  };

  const eliminar = async () => {
    if (!aEliminar) return;
    setEliminando(true);
    const resultado = await eliminarPromo(aEliminar.id);
    setEliminando(false);
    setAEliminar(null);
    if (resultado.noSql) {
      setNoSql(true);
      return;
    }
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos eliminar la promoción.");
      return;
    }
    await cargar();
    toast({ title: "Promoción eliminada", tone: "success" });
  };

  return (
    <Card className="border-amber/30">
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-soft text-amber">
              <Flame aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-h2 text-ink">Promociones relámpago</h2>
                <Badge tone={promos.some((p) => p.activa) ? "accent" : "neutral"}>
                  {promos.filter((p) => p.activa).length} en cola
                </Badge>
              </div>
              <p className="mt-1 text-sm text-ink-2">
                Programá varias ofertas. Al terminar una, entra automáticamente
                la siguiente; si no queda ninguna, Destacados recupera el ancho.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-3">
            <Lock aria-hidden="true" className="h-3 w-3" />
            Sólo admin
          </span>
        </div>

        {noSql ? (
          <p className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-amber">
            Aplicá la migración <code>20270115000000_promo_cola.sql</code> en
            Supabase para habilitar la cola. Mientras tanto, el catálogo sigue
            funcionando sin este cuadro.
          </p>
        ) : null}

        {error ? (
          <p className="rounded-md border border-danger/40 bg-danger-soft/50 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}

        {!noSql ? (
          <>
            {promos.length > 0 ? (
              <ul className="space-y-2">
                {promos.map((promo) => {
                  const producto = productos.find((fila) => fila.id === promo.productoId);
                  return (
                    <li
                      key={promo.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/40 p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-surface">
                          {producto?.imagen_url ?? producto?.imagenes?.[0] ? (
                            <img
                              src={producto?.imagen_url ?? producto?.imagenes?.[0] ?? ""}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImageOff aria-hidden="true" className="h-4 w-4 text-ink-3" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {producto?.nombre ?? "Producto eliminado"}
                          </p>
                          <p className="text-[11px] text-ink-3">
                            {fechaLegible(promo.iniciaEn)} → {fechaLegible(promo.terminaEn)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={promo.activa ? "accent" : "neutral"}>
                          {estadoPromo(promo, Date.now())}
                        </Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!promo.activa || apagandoId !== null}
                          loading={apagandoId === promo.id}
                          onClick={() => void apagar(promo)}
                          iconLeft={<Power aria-hidden="true" className="h-3.5 w-3.5" />}
                        >
                          Apagar
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Eliminar promo"
                          onClick={() => setAEliminar(promo)}
                          className="text-ink-3 hover:text-danger"
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-md border border-line bg-surface-2/40 px-3 py-2 text-xs text-ink-3">
                Todavía no hay promociones. Creá la primera abajo.
              </p>
            )}

            <div className="grid gap-4 border-t border-line pt-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="space-y-3">
                <label className="block text-sm font-semibold text-ink" htmlFor="promo-producto">
                  Producto para la próxima promo
                </label>
                <select
                  id="promo-producto"
                  value={productoId}
                  onChange={(evento) => setProductoId(evento.target.value)}
                  disabled={cargando || guardando}
                  className="focus-ring min-h-[44px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                >
                  <option value="">Elegí un producto…</option>
                  {elegibles.map((producto) => (
                    <option key={producto.id} value={producto.id}>
                      {producto.nombre} · {producto.stock_actual} en stock
                    </option>
                  ))}
                </select>

                {seleccionado ? (
                  <div className="flex gap-3 rounded-lg border border-line bg-surface-2/50 p-3">
                    {seleccionado.imagen_url ?? seleccionado.imagenes?.[0] ? (
                      <img
                        src={seleccionado.imagen_url ?? seleccionado.imagenes?.[0] ?? ""}
                        alt=""
                        className="h-16 w-16 shrink-0 rounded-md border border-line object-cover"
                      />
                    ) : (
                      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-3">
                        <ImageOff aria-hidden="true" className="h-5 w-5" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {seleccionado.nombre}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-2">
                        {precioCatalogo(precios?.contadoVigente ?? 0)} ·{" "}
                        {seleccionado.stock_actual}{" "}
                        {seleccionado.stock_actual === 1 ? "unidad" : "unidades"}
                      </p>
                      {precios?.resumenCuotas ? (
                        <p className="text-xs text-ink-3">En cuotas: {precios.resumenCuotas}</p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <label className="block text-sm font-semibold text-ink" htmlFor="promo-dias">
                  Duración
                </label>
                <select
                  id="promo-dias"
                  value={dias}
                  onChange={(evento) => {
                    setDias(Number(evento.target.value));
                    setMensajeAutomatico(true);
                  }}
                  disabled={cargando || guardando}
                  className="focus-ring min-h-[44px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                >
                  {PROMO_DURACIONES_DIAS.map((cantidad) => (
                    <option key={cantidad} value={cantidad}>
                      {cantidad} {cantidad === 1 ? "día" : "días"}
                    </option>
                  ))}
                </select>

                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-xs font-medium text-ink-2">
                    Descuento %
                    <input
                      type="number"
                      min="1"
                      max="90"
                      step="1"
                      value={descuentoPorcentaje}
                      onChange={(evento) => {
                        setDescuentoPorcentaje(evento.target.value);
                        setPrecioPromocional("");
                      }}
                      disabled={cargando || guardando}
                      placeholder="Ej. 20"
                      className="focus-ring mt-1 min-h-[44px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                    />
                  </label>
                  <label className="text-xs font-medium text-ink-2">
                    Precio promocional
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={precioPromocional}
                      onChange={(evento) => {
                        setPrecioPromocional(evento.target.value);
                        setDescuentoPorcentaje("");
                      }}
                      disabled={cargando || guardando}
                      placeholder="Ej. 24000"
                      className="focus-ring mt-1 min-h-[44px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                    />
                  </label>
                </div>
                <p className="text-xs text-ink-3">
                  {descuentoVista
                    ? `${precioCatalogo(descuentoVista.normal)} → ${precioCatalogo(
                        descuentoVista.promocional,
                      )} · -${descuentoVista.porcentaje}% OFF`
                    : "Completá uno de los dos; el otro se calcula solo."}
                </p>

                <label className="flex items-start gap-2 rounded-md border border-line bg-surface-2/40 px-2.5 py-2 text-xs text-ink-2">
                  <input
                    type="checkbox"
                    checked={simultanea}
                    onChange={(evento) => setSimultanea(evento.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]"
                  />
                  <span>
                    Activar en simultáneo con otras promos vigentes. Si no,
                    espera en la cola.
                  </span>
                </label>
              </div>

              <div className="space-y-3">
                <label className="block text-sm font-semibold text-ink" htmlFor="promo-mensaje">
                  Mensaje de urgencia{" "}
                  <span className="font-normal text-ink-3">(opcional)</span>
                </label>
                <textarea
                  id="promo-mensaje"
                  value={mensaje}
                  onChange={(evento) => {
                    setMensaje(evento.target.value);
                    setMensajeAutomatico(false);
                  }}
                  maxLength={PROMO_MENSAJE_MAX}
                  rows={3}
                  placeholder={mensajePromoSugerido(dias)}
                  className="focus-ring w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-3"
                />
                <div className="flex items-start gap-2 rounded-md border border-line bg-surface-2/40 px-2.5 py-2 text-xs text-ink-2">
                  <CalendarClock aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Se programa del <strong>{fechaLegible(inicio)}</strong> al{" "}
                    <strong>{fechaLegible(fin)}</strong>.
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <Button
                type="button"
                onClick={() => void agregar()}
                loading={guardando}
                disabled={guardando || cargando}
                iconLeft={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2} />}
              >
                {promos.some((promo) => promo.activa) ? "Agregar a la cola" : "Publicar promo"}
              </Button>
              <span className="text-xs text-ink-3">
                La RPC pública elige la promo vigente; al vencer pasa sola a la siguiente.
              </span>
            </div>
          </>
        ) : null}
      </div>

      <ConfirmDialog
        open={Boolean(aEliminar)}
        title="¿Eliminar esta promoción?"
        description="Se borra de la cola. Las demás promociones no se modifican."
        confirmLabel="Eliminar promo"
        tone="danger"
        loading={eliminando}
        onConfirm={() => void eliminar()}
        onClose={() => setAEliminar(null)}
      />
    </Card>
  );
}
