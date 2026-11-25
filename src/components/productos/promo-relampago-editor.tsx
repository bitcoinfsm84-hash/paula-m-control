"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Flame, ImageOff, Lock, Pencil, Power, Plus, Search, Trash2, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { precioCatalogo, preciosProducto } from "@/lib/catalogo";
import { estaVisible } from "@/lib/producto";
import {
  actualizarPromo,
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

/** Ya terminó su ventana: se puede ocultar de la lista y limpiar en lote. */
function estaExpirada(promo: PromoAdmin, ahora: number): boolean {
  return new Date(promo.terminaEn).getTime() <= ahora;
}

function normalizarBusqueda(valor: string): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function diasDePromo(promo: PromoAdmin): number {
  const inicio = new Date(promo.iniciaEn).getTime();
  const fin = new Date(promo.terminaEn).getTime();
  if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin <= inicio) {
    return PROMO_DURACION_DEFAULT;
  }
  const dias = Math.round((fin - inicio) / (24 * 60 * 60 * 1000));
  return Math.min(7, Math.max(1, dias || 1));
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
  const [cuotasPromo, setCuotasPromo] = useState("");
  const [montoCuotaPromo, setMontoCuotaPromo] = useState("");
  const [simultanea, setSimultanea] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [buscarProducto, setBuscarProducto] = useState("");
  const [error, setError] = useState("");
  const [aEliminar, setAEliminar] = useState<PromoAdmin | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const [mostrarVencidas, setMostrarVencidas] = useState(false);
  const [limpiarAbierto, setLimpiarAbierto] = useState(false);
  const [limpiando, setLimpiando] = useState(false);

  const elegibles = useMemo(
    () =>
      productos.filter(
        (producto) =>
          producto.activo && producto.stock_actual > 0 && estaVisible(producto),
      ),
    [productos],
  );

  const promosElegibles = useMemo(() => {
    const termino = normalizarBusqueda(buscarProducto);
    if (!termino) return elegibles;
    return elegibles.filter((producto) => {
      const texto = normalizarBusqueda(
        `${producto.nombre} ${producto.categoria} ${producto.codigo ?? ""}`,
      );
      return texto.includes(termino);
    });
  }, [buscarProducto, elegibles]);

  const promoEditada = promos.find((promo) => promo.id === editandoId) ?? null;
  const seleccionado = productos.find((producto) => producto.id === productoId);
  const precios = seleccionado ? preciosProducto(seleccionado) : null;
  const inicio = useMemo(
    () =>
      promoEditada
        ? promoEditada.iniciaEn
        : simultanea
          ? new Date().toISOString()
          : inicioColaSiguiente(promos),
    [promoEditada, promos, simultanea],
  );
  const fin = fechaFinDesdeInicio(inicio, dias);
  const descuentoVista = calcularDescuentoPromo(
    seleccionado?.precio_venta ?? 0,
    Number(descuentoPorcentaje) || null,
    Number(precioPromocional) || null,
  );
  const cuotasNumero = Math.max(
    0,
    Math.min(48, Math.trunc(Number(cuotasPromo) || 0)),
  );
  const montoCuotaNumero = Math.max(0, Number(montoCuotaPromo) || 0);
  const totalPlanPromo = cuotasNumero * montoCuotaNumero;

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

  const limpiarFormulario = () => {
    setEditandoId(null);
    setBuscarProducto("");
    setMensajeAutomatico(true);
    setMensaje(mensajePromoSugerido(dias));
    setDescuentoPorcentaje("");
    setPrecioPromocional("");
    setCuotasPromo("");
    setMontoCuotaPromo("");
    setSimultanea(false);
    setError("");
    setProductoId(elegibles[0]?.id ?? "");
  };

  const editar = (promo: PromoAdmin) => {
    setEditandoId(promo.id);
    setProductoId(promo.productoId);
    setDias(diasDePromo(promo));
    setMensaje(promo.mensaje);
    setMensajeAutomatico(false);
    setDescuentoPorcentaje(
      promo.descuentoPorcentaje ? String(promo.descuentoPorcentaje) : "",
    );
    setPrecioPromocional(
      promo.precioPromocional ? String(promo.precioPromocional) : "",
    );
    setCuotasPromo(
      promo.cuotasCantidad ? String(promo.cuotasCantidad) : "",
    );
    setMontoCuotaPromo(
      promo.montoCuota ? String(promo.montoCuota) : "",
    );
    setSimultanea(promo.simultanea);
    setBuscarProducto("");
    setError("");
  };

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
    if ((cuotasNumero > 0) !== (montoCuotaNumero > 0)) {
      toast({
        title: "Completá el plan de cuotas",
        description:
          "Ingresá cantidad de cuotas y monto por cuota, o dejá ambos vacíos.",
        tone: "error",
      });
      return;
    }

    setGuardando(true);
    setError("");
    const ahora = Date.now();
    const orden = promoEditada
      ? promoEditada.orden
      : Math.max(0, ...promos.map((promo) => promo.orden)) + 1;
    const resultado = promoEditada
      ? await actualizarPromo({
          promoId: promoEditada.id,
          negocioId,
          productoId,
          iniciaEn: promoEditada.iniciaEn,
          terminaEn: fin,
          mensaje: normalizarMensajePromo(mensaje, dias),
          activa: promoEditada.activa,
          dias,
          orden,
          precioPromocional: descuentoVista.promocional,
          descuentoPorcentaje: descuentoVista.porcentaje,
          cuotasCantidad: cuotasNumero || null,
          montoCuota: montoCuotaNumero || null,
          simultanea,
        })
      : await guardarPromo({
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
          cuotasCantidad: cuotasNumero || null,
          montoCuota: montoCuotaNumero || null,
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
      title: promoEditada
        ? "Promoción actualizada"
        : enCola
          ? "Promo agregada a la cola"
          : "Promoción publicada",
      description: promoEditada
        ? "Los cambios ya están guardados."
        : enCola
          ? `Empieza el ${fechaLegible(inicio)}.`
          : "Ya se muestra en la vidriera.",
      tone: "success",
    });
    limpiarFormulario();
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

  const ahoraMs = Date.now();
  const expiradas = promos.filter((promo) => estaExpirada(promo, ahoraMs));
  const visibles = promos.filter(
    (promo) => mostrarVencidas || !estaExpirada(promo, ahoraMs),
  );

  const limpiarVencidas = async () => {
    if (expiradas.length === 0) return;
    setLimpiando(true);
    let fallos = 0;
    let faltaSql = false;
    for (const promo of expiradas) {
      const resultado = await eliminarPromo(promo.id);
      if (resultado.noSql) {
        faltaSql = true;
        break;
      }
      if (!resultado.ok) fallos += 1;
    }
    setLimpiando(false);
    setLimpiarAbierto(false);
    if (faltaSql) {
      setNoSql(true);
      return;
    }
    await cargar();
    toast(
      fallos > 0
        ? {
            title: "Limpieza incompleta",
            description: `${fallos} promoción(es) no se pudieron borrar.`,
            tone: "error",
          }
        : { title: "Promociones vencidas eliminadas", tone: "success" },
    );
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
            Aplicá las migraciones{" "}
            <code>20270115000000_promo_cola.sql</code>,{" "}
            <code>20270116000000_promo_descuento_simultaneas.sql</code> y{" "}
            <code>20270117000000_promo_cuotas.sql</code> en Supabase para
            habilitar la cola, los descuentos y las cuotas. Mientras tanto, el
            catálogo sigue funcionando sin este cuadro.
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
              <>
                <ul className="space-y-2">
                  {visibles.map((promo) => {
                    const producto = productos.find(
                      (fila) => fila.id === promo.productoId,
                    );
                    const archivado = !producto;
                    const nombreProducto =
                      producto?.nombre ??
                      promo.productoNombre ??
                      "Producto archivado";
                    return (
                      <li
                        key={promo.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/40 p-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-surface">
                            {producto?.imagen_url ?? producto?.imagenes?.[0] ? (
                              <img
                                src={
                                  producto?.imagen_url ??
                                  producto?.imagenes?.[0] ??
                                  ""
                                }
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <ImageOff aria-hidden="true" className="h-4 w-4 text-ink-3" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">
                              {nombreProducto}
                            </p>
                            <p className="text-[11px] text-ink-3">
                              {fechaLegible(promo.iniciaEn)} →{" "}
                              {fechaLegible(promo.terminaEn)}
                            </p>
                          </div>
                          {archivado ? (
                            <Badge tone="outline" className="shrink-0">
                              Archivado
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={promo.activa ? "accent" : "neutral"}>
                            {estadoPromo(promo, ahoraMs)}
                          </Badge>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => editar(promo)}
                            disabled={archivado}
                            title={
                              archivado
                                ? "El producto ya no está en el catálogo; podés eliminar la promo."
                                : undefined
                            }
                            iconLeft={<Pencil aria-hidden="true" className="h-3.5 w-3.5" />}
                          >
                            Editar
                          </Button>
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

                {expiradas.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-2/30 px-3 py-2 text-xs text-ink-2">
                    <button
                      type="button"
                      onClick={() => setMostrarVencidas((valor) => !valor)}
                      className="focus-ring rounded-sm font-semibold text-accent hover:underline"
                    >
                      {mostrarVencidas
                        ? "Ocultar vencidas"
                        : `Ver vencidas (${expiradas.length})`}
                    </button>
                    {mostrarVencidas ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setLimpiarAbierto(true)}
                        disabled={limpiando}
                        iconLeft={<Trash2 aria-hidden="true" className="h-3.5 w-3.5" />}
                      >
                        Limpiar vencidas
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="rounded-md border border-line bg-surface-2/40 px-3 py-2 text-xs text-ink-3">
                Todavía no hay promociones. Creá la primera abajo.
              </p>
            )}

            <div className="grid gap-4 border-t border-line pt-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="space-y-3">
                <label className="block text-sm font-semibold text-ink" htmlFor="promo-producto-buscar">
                  Buscar producto para la promo
                </label>
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                  />
                  <input
                    id="promo-producto-buscar"
                    type="search"
                    value={buscarProducto}
                    onChange={(evento) => setBuscarProducto(evento.target.value)}
                    disabled={cargando || guardando}
                    placeholder="Nombre, categoría o SKU…"
                    className="focus-ring min-h-[44px] w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-3"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto rounded-md border border-line bg-surface">
                  {promosElegibles.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-ink-3">
                      No encontramos productos con ese texto.
                    </p>
                  ) : (
                    promosElegibles.map((producto) => {
                      const activo = producto.id === productoId;
                      return (
                        <button
                          key={producto.id}
                          type="button"
                          aria-pressed={activo}
                          onClick={() => setProductoId(producto.id)}
                          className={
                            activo
                              ? "focus-ring flex w-full items-center justify-between gap-2 border-b border-line bg-amber-soft/50 px-3 py-2 text-left last:border-b-0"
                              : "focus-ring flex w-full items-center justify-between gap-2 border-b border-line px-3 py-2 text-left last:border-b-0 hover:bg-surface-2/60"
                          }
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-ink">
                              {producto.nombre}
                            </span>
                            <span className="block truncate text-[11px] text-ink-3">
                              {producto.categoria}
                              {producto.codigo ? ` · ${producto.codigo}` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 text-[11px] text-ink-3 tabular">
                            {producto.stock_actual} en stock
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
                <p className="text-[11px] text-ink-3">
                  {promosElegibles.length} de {elegibles.length} productos
                  disponibles.
                </p>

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

                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-xs font-medium text-ink-2">
                    Cuotas de la oferta{" "}
                    <span className="font-normal text-ink-3">(opcional)</span>
                    <input
                      type="number"
                      min="1"
                      max="48"
                      step="1"
                      value={cuotasPromo}
                      onChange={(evento) => {
                        const valor = evento.target.value;
                        setCuotasPromo(valor);
                        const numero = Math.trunc(Number(valor) || 0);
                        if (numero > 0 && descuentoVista) {
                          setMontoCuotaPromo(
                            String(
                              Math.round(
                                (descuentoVista.promocional / numero) * 100,
                              ) / 100,
                            ),
                          );
                        }
                      }}
                      disabled={cargando || guardando}
                      placeholder="Ej. 3"
                      className="focus-ring mt-1 min-h-[44px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                    />
                  </label>
                  <label className="text-xs font-medium text-ink-2">
                    Monto por cuota
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={montoCuotaPromo}
                      onChange={(evento) =>
                        setMontoCuotaPromo(evento.target.value)
                      }
                      disabled={cargando || guardando}
                      placeholder="Ej. 28333"
                      className="focus-ring mt-1 min-h-[44px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                    />
                  </label>
                </div>
                <p className="text-xs text-ink-3">
                  {cuotasNumero > 0 && montoCuotaNumero > 0
                    ? `${cuotasNumero} cuotas de ${precioCatalogo(
                        montoCuotaNumero,
                      )} = ${precioCatalogo(totalPlanPromo)}`
                    : "Opcional: si no cargás cuotas, la venta usa el plan normal."}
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
                {promoEditada
                  ? "Guardar cambios"
                  : simultanea ||
                      new Date(inicio).getTime() <= Date.now() + 1000
                    ? "Publicar ahora"
                    : "Agregar a la cola"}
              </Button>
              {promoEditada ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={limpiarFormulario}
                  disabled={guardando}
                  iconLeft={<X aria-hidden="true" className="h-4 w-4" />}
                >
                  Cancelar edición
                </Button>
              ) : null}
              <span className="text-xs text-ink-3">
                {promoEditada
                  ? "Guardá sin borrar ni recrear la promo."
                  : simultanea
                    ? "Se publica ahora junto a las demás promos vigentes."
                    : "Se programa detrás de la última promo activa."}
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

      <ConfirmDialog
        open={limpiarAbierto}
        title={
          expiradas.length === 1
            ? "¿Eliminar la promoción vencida?"
            : `¿Eliminar ${expiradas.length} promociones vencidas?`
        }
        description="Solo se borran las que ya terminaron. Las promociones vigentes y las apagadas se conservan."
        confirmLabel="Limpiar vencidas"
        tone="danger"
        loading={limpiando}
        onConfirm={() => void limpiarVencidas()}
        onClose={() => {
          if (!limpiando) setLimpiarAbierto(false);
        }}
      />
    </Card>
  );
}
