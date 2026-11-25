"use client";

import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import {
  tenenciaDeRevendedora,
  validarDevolucionTenencia,
  validarEntregaTenencia,
  type RevendedoraEquipo,
  type TenenciaProducto,
} from "@/lib/tenenciaStock";
import {
  asignarTenencia,
  devolverTenencia,
} from "@/lib/tenenciaStockNube";

type Modo = "entrega" | "devolucion";

export interface EntregaTenenciaSheetProps {
  open: boolean;
  onClose: () => void;
  producto: TenenciaProducto | null;
  revendedoras: readonly RevendedoraEquipo[];
  modoInicial?: Modo;
  revendedorInicial?: string | null;
  onDone?: () => void;
}

/**
 * Entrega o devolución de mercadería a una revendedora (Fase 92).
 *
 * Entregar no cambia el stock total; sólo pasa unidades de “disponible” a
 * “en mano”. Devolver sin vender hace el camino inverso.
 */
export function EntregaTenenciaSheet({
  open,
  onClose,
  producto,
  revendedoras,
  modoInicial = "entrega",
  revendedorInicial = null,
  onDone,
}: EntregaTenenciaSheetProps) {
  const { toast } = useToast();
  const [modo, setModo] = useState<Modo>(modoInicial);
  const [revendedorId, setRevendedorId] = useState(revendedorInicial ?? "");
  const [cantidad, setCantidad] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setModo(modoInicial);
    setRevendedorId(revendedorInicial ?? "");
    setCantidad("");
    setNota("");
    setError("");
  }, [open, producto?.id, modoInicial, revendedorInicial]);

  const enMano = useMemo(
    () => (producto ? tenenciaDeRevendedora(producto, revendedorId) : 0),
    [producto, revendedorId],
  );

  const maximo = modo === "entrega" ? (producto?.disponible ?? 0) : enMano;

  const enviar = async () => {
    if (!producto) return;
    setError("");

    if (!revendedorId) {
      setError("Elegí la revendedora.");
      return;
    }

    const numero = Math.trunc(Number(cantidad));
    const validado =
      modo === "entrega"
        ? validarEntregaTenencia(numero, producto.disponible)
        : validarDevolucionTenencia(numero, enMano);
    if (validado) {
      setError(validado);
      return;
    }

    setGuardando(true);
    const resultado =
      modo === "entrega"
        ? await asignarTenencia({
            revendedorId,
            productoId: producto.id,
            cantidad: numero,
            nota,
          })
        : await devolverTenencia({
            revendedorId,
            productoId: producto.id,
            cantidad: numero,
            nota,
          });
    setGuardando(false);

    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos guardar el movimiento.");
      toast({
        title: "No pudimos guardar",
        description: resultado.error,
        tone: "error",
      });
      return;
    }

    toast({
      title: modo === "entrega" ? "Mercadería entregada" : "Mercadería devuelta",
      description: `${numero} unidad${numero === 1 ? "" : "es"} de ${producto.nombre}.`,
      tone: "success",
    });
    onDone?.();
    onClose();
  };

  const sinRevendedoras = revendedoras.length === 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={modo === "entrega" ? "Entregar mercadería" : "Volver al depósito"}
      description="El stock total no cambia: se mueve entre disponible y en mano de la revendedora."
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            onClick={() => void enviar()}
            loading={guardando}
            disabled={guardando || sinRevendedoras || !producto}
          >
            {modo === "entrega" ? "Entregar" : "Registrar devolución"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {producto ? (
          <div className="rounded-md border border-line bg-surface-2/40 px-3 py-2 text-sm text-ink-2">
            <p className="font-semibold text-ink">{producto.nombre}</p>
            <p className="mt-0.5 text-xs">
              Stock total: {producto.stockTotal} · En mano: {producto.enMano} ·
              Disponible: {producto.disponible}
            </p>
          </div>
        ) : null}

        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
            Movimiento
          </p>
          <Segmented
            value={modo}
            onChange={(valor) => setModo(valor as Modo)}
            options={[
              { value: "entrega", label: "Entregar" },
              { value: "devolucion", label: "Devolver" },
            ]}
            className="mt-1"
          />
        </div>

        <label className="block">
          <span className="text-sm font-medium text-ink-2">Revendedora</span>
          <select
            value={revendedorId}
            onChange={(evento) => setRevendedorId(evento.target.value)}
            disabled={guardando || sinRevendedoras}
            className="focus-ring mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 text-body text-ink"
          >
            <option value="">
              {sinRevendedoras ? "No hay revendedoras activas" : "Elegí una revendedora"}
            </option>
            {revendedoras.map((revendedora) => (
              <option key={revendedora.id} value={revendedora.id}>
                {revendedora.nombre}
                {modo === "devolucion"
                  ? ` · ${producto ? tenenciaDeRevendedora(producto, revendedora.id) : 0} en mano`
                  : ""}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm font-medium text-ink-2">
            Cantidad ({modo === "entrega" ? "disponible" : "en mano"}:{" "}
            {Math.max(0, maximo)})
          </span>
          <Input
            type="number"
            min="1"
            max={Math.max(1, maximo)}
            step="1"
            inputMode="numeric"
            value={cantidad}
            onChange={(evento) => setCantidad(evento.target.value)}
            disabled={guardando || sinRevendedoras}
            placeholder="1"
            className="mt-1 h-11 font-mono"
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium text-ink-2">Nota (opcional)</span>
          <Textarea
            rows={2}
            value={nota}
            onChange={(evento) => setNota(evento.target.value)}
            maxLength={200}
            disabled={guardando}
            placeholder="Ej. entrega en el local, retiro parcial…"
            className="mt-1"
          />
        </label>

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
