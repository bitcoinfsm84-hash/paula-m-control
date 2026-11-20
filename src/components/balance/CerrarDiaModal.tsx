"use client";

import { useEffect, useState } from "react";
import { Calculator, CheckCircle2, AlertTriangle } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatMoney, todayISO } from "@/lib/format";
import { calcularCierreDelDia, cerrarCajaLocal } from "@/hooks/useData";

interface CerrarDiaModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function CerrarDiaModal({ open, onClose, onSuccess }: CerrarDiaModalProps) {
  const { toast } = useToast();
  const [calculado, setCalculado] = useState<{
    fecha: string;
    total_cobrado: number;
    efectivo_sistema: number;
    transferencia_sistema: number;
    gastos_total: number;
    gastos_efectivo: number;
    gastos_transferencia: number;
  } | null>(null);
  const [efectivoReal, setEfectivoReal] = useState("");
  const [notas, setNotas] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [diferencia, setDiferencia] = useState(0);

  const hoy = todayISO();

  useEffect(() => {
    if (open) {
      calcularCierreDelDia(todayISO()).then(setCalculado);
      setEfectivoReal("");
      setNotas("");
      setDiferencia(0);
    }
  }, [open]);

  useEffect(() => {
    if (calculado && efectivoReal) {
      const diff = Number(efectivoReal) - (calculado.efectivo_sistema || 0);
      setDiferencia(diff);
    }
  }, [efectivoReal, calculado]);

  if (!open) return null;

  const handleGuardar = async () => {
    const efectivo = efectivoReal ? Number(efectivoReal) : 0;
    if (efectivo < 0) {
      toast({ title: "Error", description: "El efectivo no puede ser negativo", tone: "error" });
      return;
    }

    setGuardando(true);
    try {
      await cerrarCajaLocal({
        fecha: todayISO(),
        efectivo_real: Number(efectivoReal) || 0,
        notas: notas.trim() || null,
      });
      toast({
        title: "Cierre guardado",
        description: "El arqueo del día quedó registrado correctamente.",
        tone: "success",
      });
      onClose();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "No pudimos guardar el cierre";
      toast({ title: "Error", description: msg, tone: "error" });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Cierre de Caja" description="Registrá el efectivo real y cerrá la caja del día.">
      {/* Resumen del sistema */}
      <div className="bg-surface-2 p-4 space-y-3 rounded-lg">
        <h3 className="font-semibold text-ink">Resumen del sistema (hoy)</h3>
        <p className="text-xs text-ink-3">Montos calculados automáticamente según los cobros registrados.</p>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="space-y-1">
            <p className="text-ink-2">Total cobrado</p>
            <p className="tabular text-lg font-semibold text-ink">{formatMoney(calculado?.total_cobrado || 0)}</p>
          </div>
          <div className="space-y-1">
            <p className="text-ink-2">Efectivo (sistema)</p>
            <p className="tabular text-lg font-semibold text-ink">{formatMoney(calculado?.efectivo_sistema || 0)}</p>
          </div>
          <div className="space-y-1">
            <p className="text-ink-2">Transferencia (sistema)</p>
            <p className="tabular text-lg font-semibold text-accent">{formatMoney(calculado?.transferencia_sistema || 0)}</p>
          </div>
        </div>

        {/* Fase 47: los pagos a proveedores del día ya están restados de los
            esperados en efectivo/transferencia. Se muestran para que el arqueo
            se entienda. */}
        {(calculado?.gastos_total || 0) > 0 ? (
          <div className="rounded-md border border-amber/40 bg-amber-soft/40 px-3 py-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-ink-2">Pagos a proveedores (hoy)</span>
              <span className="tabular font-semibold text-ink">
                −{formatMoney(calculado?.gastos_total || 0)}
              </span>
            </div>
            <p className="mt-1 text-xs text-ink-2">
              {formatMoney(calculado?.gastos_efectivo || 0)} en efectivo ·{" "}
              {formatMoney(calculado?.gastos_transferencia || 0)} por transferencia.
              Ya está descontado de los esperados.
            </p>
          </div>
        ) : null}
      </div>

      {/* Ingreso de efectivo real */}
      <div className="space-y-3">
        <h3 className="font-semibold text-ink">Arqueo físico</h3>
        <p className="text-xs text-ink-3">Ingresá cuánto efectivo tenés realmente en la mano.</p>
        <Field label="Efectivo en mano ($)" htmlFor="efectivo-real">
          <Input
            id="efectivo-real"
            type="number"
            step="0.01"
            min="0"
            value={efectivoReal}
            onChange={(e) => setEfectivoReal(e.target.value)}
            placeholder="0.00"
            inputMode="decimal"
            autoComplete="off"
            className="text-lg font-mono tabular"
          />
        </Field>
        <p className="text-xs text-ink-3">Ingresá el total de billetes y monedas que contaste.</p>
      </div>

      {/* Diferencia */}
      <div className={`rounded-lg border-2 p-4 space-y-2 ${diferencia > 0 ? "border-amber/50 bg-amber-soft/30" : diferencia < 0 ? "border-danger/50 bg-danger-soft/30" : "border-accent/50 bg-accent-soft/30"}`}>
        <h3 className="font-semibold text-ink">Diferencia (Efectivo real - Efectivo sistema)</h3>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {diferencia > 0 ? (
              <AlertTriangle className="h-5 w-5 text-amber" strokeWidth={2} />
            ) : diferencia < 0 ? (
              <AlertTriangle className="h-5 w-5 text-danger" strokeWidth={2} />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-accent" strokeWidth={2} />
            )}
            <p className={`text-h3 font-semibold tabular ${diferencia > 0 ? "text-amber" : diferencia < 0 ? "text-danger" : "text-accent"}`}>
              {formatMoney(Math.abs(diferencia))}
            </p>
          </div>
          <span className={`inline-block px-2 py-1 rounded text-xs font-semibold ${diferencia > 0 ? "bg-amber/20 text-amber" : diferencia < 0 ? "bg-danger/20 text-danger" : "bg-accent/20 text-accent"}`}>
            {diferencia > 0 ? `Sobra ${formatMoney(Math.abs(diferencia))}` : diferencia < 0 ? `Falta ${formatMoney(Math.abs(diferencia))}` : "Cuadra exacto"}
          </span>
        </div>
        <p className="text-xs text-center text-ink-3">
          {diferencia > 0
            ? "Sobró plata: el efectivo en mano supera al sistema."
            : diferencia < 0
            ? "Falta plata: el efectivo en mano es menor al sistema."
            : "El arqueo cuadra perfecto."}
        </p>
      </div>

      {/* Notas */}
      <div className="space-y-2">
        <h4 className="font-medium text-ink">Notas (opcional)</h4>
        <textarea
          id="notas-cierre"
          rows={2}
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Ej. Falta $500 del turno mañana, revisar."
          className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:ring focus:border-accent resize-none"
        />
      </div>

      {/* Footer with buttons */}
      <div className="flex gap-2 pt-2">
        <Button
          variant="outline"
          onClick={onClose}
          disabled={guardando}
          className="flex-1"
        >
          Cancelar
        </Button>
        <Button
          onClick={handleGuardar}
          loading={guardando}
          className="flex-1 gap-2"
        >
          <Calculator className="h-4 w-4" strokeWidth={2} />
          Guardar cierre
        </Button>
      </div>
    </Sheet>
  );
}