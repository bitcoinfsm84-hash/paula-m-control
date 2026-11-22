"use client";

import { useEffect, useMemo, useState } from "react";
import { Flame, ImageOff, Lock, Power, Save, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { precioCatalogo, preciosProducto } from "@/lib/catalogo";
import { estaVisible } from "@/lib/producto";
import {
  apagarPromo,
  consultarPromoAdmin,
  eliminarPromo,
  guardarPromo,
} from "@/lib/promoNube";
import {
  fechaFinPromo,
  mensajePromoSugerido,
  normalizarMensajePromo,
  puedeGestionarPromo,
  PROMO_DURACIONES_DIAS,
  PROMO_DURACION_DEFAULT,
  PROMO_MENSAJE_MAX,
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

/**
 * Editor exclusivo de la dueña/admin. No se renderiza para empleadas ni
 * revendedoras; además, la RLS de Supabase vuelve a validar el rol.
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
  const [cargando, setCargando] = useState(true);
  const [noSql, setNoSql] = useState(false);
  const [guardando, setGuardando] = useState<
    "publicar" | "apagar" | "eliminar" | null
  >(null);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [productoId, setProductoId] = useState("");
  const [dias, setDias] = useState<number>(PROMO_DURACION_DEFAULT);
  const [mensaje, setMensaje] = useState("");
  const [mensajeAutomatico, setMensajeAutomatico] = useState(true);
  const [activa, setActiva] = useState(false);
  const [vence, setVence] = useState<string | null>(null);
  const [error, setError] = useState("");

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

  useEffect(() => {
    if (!esAdmin || !negocioId) return;
    let cancelado = false;

    setCargando(true);
    setError("");
    void consultarPromoAdmin(negocioId).then((estado) => {
      if (cancelado) return;
      setCargando(false);
      if (estado.estado === "no_sql") {
        setNoSql(true);
        return;
      }
      if (estado.estado === "error") {
        setError(estado.error);
        return;
      }
      const promo = estado.promo;
      if (!promo) {
        setProductoId(elegibles[0]?.id ?? "");
        setMensaje(mensajePromoSugerido(PROMO_DURACION_DEFAULT));
        setMensajeAutomatico(true);
        return;
      }

      setProductoId(promo.productoId);
      setMensaje(promo.mensaje);
      setMensajeAutomatico(!promo.mensaje.trim());
      setActiva(promo.activa);
      setVence(promo.terminaEn);
      const restante = Math.ceil(
        (new Date(promo.terminaEn).getTime() - Date.now()) / 86400000,
      );
      setDias(
        Math.min(7, Math.max(1, Number.isFinite(restante) ? restante : 1)),
      );
    });

    return () => {
      cancelado = true;
    };
    // `elegibles` cambia con el catálogo; no queremos recargar en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esAdmin, negocioId]);

  if (!puedeGestionarPromo(esAdmin)) return null;

  const actualizarMensaje = (cantidad: number) => {
    setMensajeAutomatico(true);
    setMensaje(mensajePromoSugerido(cantidad));
  };

  const guardar = async (publicar: boolean) => {
    if (!productoId) {
      toast({
        title: "Elegí un producto",
        description: "La promo necesita un producto activo y con stock.",
        tone: "error",
      });
      return;
    }
    if (publicar && seleccionado && !elegibles.some((p) => p.id === productoId)) {
      toast({
        title: "Ese producto no se puede promocionar",
        description: "Revisá que esté visible, activo y con stock.",
        tone: "error",
      });
      return;
    }

    setGuardando(publicar ? "publicar" : "apagar");
    setError("");
    const terminaEn = fechaFinPromo(dias);
    const resultado = await guardarPromo({
      negocioId,
      productoId,
      terminaEn,
      mensaje: normalizarMensajePromo(mensaje, dias),
      activa: publicar,
      dias,
    });
    setGuardando(null);

    if (resultado.noSql) {
      setNoSql(true);
      return;
    }
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos guardar la promoción.");
      return;
    }

    setActiva(publicar);
    setVence(terminaEn);
    setMensaje(normalizarMensajePromo(mensaje, dias));
    setMensajeAutomatico(false);
    toast({
      title: publicar ? "Promoción publicada" : "Promoción apagada",
      description: publicar
        ? "Ya se muestra en el segundo cuadro del catálogo."
        : "Dejó de mostrarse en el catálogo.",
      tone: "success",
    });
  };

  const apagar = async () => {
    if (!activa) return;
    setGuardando("apagar");
    const resultado = await apagarPromo(negocioId);
    setGuardando(null);
    if (resultado.noSql) {
      setNoSql(true);
      return;
    }
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos apagar la promoción.");
      return;
    }
    setActiva(false);
    toast({
      title: "Promoción apagada",
      description: "Dejó de mostrarse en el catálogo.",
      tone: "success",
    });
  };

  const eliminar = async () => {
    setGuardando("eliminar");
    const resultado = await eliminarPromo(negocioId);
    setGuardando(null);
    setConfirmarEliminar(false);
    if (resultado.noSql) {
      setNoSql(true);
      return;
    }
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos eliminar la promoción.");
      return;
    }
    setActiva(false);
    setVence(null);
    setProductoId(elegibles[0]?.id ?? "");
    setMensaje(mensajePromoSugerido(dias));
    setMensajeAutomatico(true);
    toast({
      title: "Promoción eliminada",
      description: "Ya no aparece en el editor ni en la vidriera.",
      tone: "success",
    });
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
                <h2 className="text-h2 text-ink">Promoción relámpago</h2>
                <Badge tone={activa ? "accent" : "neutral"}>
                  {activa ? "Publicada" : "Apagada"}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-ink-2">
                El segundo cuadro del catálogo, con contador y vencimiento
                automático. Sólo la dueña/admin puede publicarla.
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
            Aplicá la migración <code>20270114000000_promo_relampago.sql</code>{" "}
            en Supabase para habilitar la promo. Mientras tanto, el catálogo
            público sigue funcionando sin este cuadro.
          </p>
        ) : null}

        {error ? (
          <p className="rounded-md border border-danger/40 bg-danger-soft/50 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}

        {!noSql ? (
          <>
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="space-y-3">
                <label
                  className="block text-sm font-semibold text-ink"
                  htmlFor="promo-producto"
                >
                  Producto de la promo
                </label>
                <select
                  id="promo-producto"
                  value={productoId}
                  onChange={(evento) => {
                    setProductoId(evento.target.value);
                    if (mensajeAutomatico) setMensaje(mensajePromoSugerido(dias));
                  }}
                  disabled={cargando || guardando !== null}
                  className="focus-ring min-h-[44px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                >
                  <option value="">Elegí un producto…</option>
                  {elegibles.map((producto) => (
                    <option key={producto.id} value={producto.id}>
                      {producto.nombre} · {producto.stock_actual} en stock
                    </option>
                  ))}
                  {seleccionado && !elegibles.some((p) => p.id === productoId) ? (
                    <option value={productoId}>
                      {seleccionado.nombre} · no disponible para publicar
                    </option>
                  ) : null}
                </select>

                {seleccionado ? (
                  <div className="flex gap-3 rounded-lg border border-line bg-surface-2/50 p-3">
                    {seleccionado.imagen_url ?? seleccionado.imagenes?.[0] ? (
                      <img
                        src={
                          seleccionado.imagen_url ??
                          seleccionado.imagenes?.[0] ??
                          ""
                        }
                        alt=""
                        className="h-16 w-16 shrink-0 rounded-md border border-line object-contain p-1"
                      />
                    ) : (
                      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-3">
                        <ImageOff
                          aria-hidden="true"
                          className="h-5 w-5"
                        />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {seleccionado.nombre}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-2">
                        {precioCatalogo(precios?.contadoVigente ?? 0)} ·{" "}
                        {seleccionado.stock_actual}{" "}
                        {seleccionado.stock_actual === 1
                          ? "unidad"
                          : "unidades"}
                      </p>
                      {precios?.resumenCuotas ? (
                        <p className="text-xs text-ink-3">
                          En cuotas: {precios.resumenCuotas}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <label
                  className="block text-sm font-semibold text-ink"
                  htmlFor="promo-dias"
                >
                  Duración
                </label>
                <select
                  id="promo-dias"
                  value={dias}
                  onChange={(evento) => {
                    const cantidad = Number(evento.target.value);
                    setDias(cantidad);
                    if (mensajeAutomatico) actualizarMensaje(cantidad);
                  }}
                  disabled={cargando || guardando !== null}
                  className="focus-ring min-h-[44px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                >
                  {PROMO_DURACIONES_DIAS.map((cantidad) => (
                    <option key={cantidad} value={cantidad}>
                      {cantidad} {cantidad === 1 ? "día" : "días"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3">
                <label
                  className="block text-sm font-semibold text-ink"
                  htmlFor="promo-mensaje"
                >
                  Mensaje de urgencia <span className="font-normal text-ink-3">(opcional)</span>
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
                <p className="text-xs text-ink-3">
                  Si lo dejás vacío se usa: “{mensajePromoSugerido(dias)}”
                </p>
                {vence ? (
                  <p className="text-xs text-ink-2">
                    Vence: <strong>{fechaLegible(vence)}</strong>
                    {activa ? " · contador visible" : " · apagada"}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <Button
                type="button"
                onClick={() => void guardar(true)}
                loading={guardando === "publicar"}
                disabled={guardando !== null || cargando}
                iconLeft={
                  <Save aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                }
              >
                {activa ? "Actualizar y publicar" : "Publicar promo"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void apagar()}
                loading={guardando === "apagar"}
                disabled={!activa || guardando !== null || cargando}
                iconLeft={
                  <Power aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                }
              >
                Apagar
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmarEliminar(true)}
                disabled={guardando !== null || cargando || (!activa && !vence)}
                iconLeft={
                  <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                }
                className="border-danger/30 text-danger hover:border-danger/50 hover:bg-danger-soft/30"
              >
                Eliminar
              </Button>
              <span className="text-xs text-ink-3">
                Se oculta sola al vencer, agotarse el stock o quedar oculto el
                producto.
              </span>
            </div>
          </>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmarEliminar}
        title="¿Eliminar la promoción relámpago?"
        description="Se borra la configuración del negocio. La vidriera dejará de mostrar este cuadro y no se puede deshacer."
        confirmLabel="Eliminar promo"
        tone="danger"
        loading={guardando === "eliminar"}
        onConfirm={() => void eliminar()}
        onClose={() => setConfirmarEliminar(false)}
      />
    </Card>
  );
}
