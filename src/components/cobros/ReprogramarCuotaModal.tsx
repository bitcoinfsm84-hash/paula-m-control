"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { reprogramarCuotaLocal } from "@/hooks/useData";
import { formatDateShort, todayISO } from "@/lib/format";
import type { Cuota } from "@/types/models";

/**
 * Reprogramación de una cuota impaga.
 *
 * Sólo cambia la fecha y deja una nota de acuerdo; no registra pagos ni toca
 * caja, balance o gastos.
 */
export function ReprogramarCuotaModal({
  cuota,
  onClose,
  onSuccess,
}: {
  cuota: Cuota | null;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const { toast } = useToast();
  const [fecha, setFecha] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!cuota) return;
    setFecha(todayISO());
    setNota(cuota.nota_promesa ?? "");
    setError("");
  }, [cuota]);

  if (!cuota) return null;

  const guardar = async () => {
    setError("");
    setGuardando(true);
    try {
      await reprogramarCuotaLocal({
        cuotaId: cuota.id,
        fechaVencimiento: fecha,
        nota,
      });
      toast({
        title: "Cuota reprogramada",
        description: `Nuevo vencimiento: ${formatDateShort(fecha)}.`,
        tone: "success",
      });
      onSuccess?.();
      onClose();
    } catch (fallo) {
      setError(
        fallo instanceof Error
          ? fallo.message
          : "No pudimos reprogramar la cuota.",
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Reprogramar cuota ${cuota.numero_cuota}`}
      description="Ajustá el vencimiento y dejá una nota de acuerdo. No se registra un pago."
      size="sm"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-line bg-surface-2/50 p-3">
          <CalendarClock
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-accent"
          />
          <div>
            <p className="text-sm font-semibold text-ink">
              Vencimiento actual: {formatDateShort(cuota.fecha_vencimiento)}
            </p>
            <p className="mt-0.5 text-xs text-ink-3">
              Al guardar, la cuota pasa a la nueva fecha y deja de figurar
              vencida hoy si la fecha nueva es futura.
            </p>
          </div>
        </div>

        <Field label="Nueva fecha de vencimiento" htmlFor="reprogramar-fecha">
          <Input
            id="reprogramar-fecha"
            type="date"
            value={fecha}
            min={todayISO()}
            onChange={(evento) => setFecha(evento.target.value)}
          />
        </Field>

        <Field
          label="Nota de acuerdo (opcional)"
          htmlFor="reprogramar-nota"
          hint="Máximo 120 caracteres. Queda en el historial del cliente."
        >
          <Input
            id="reprogramar-nota"
            value={nota}
            onChange={(evento) => setNota(evento.target.value.slice(0, 120))}
            maxLength={120}
            placeholder="Ej. Paga el jueves"
          />
        </Field>

        {error ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void guardar()}
            loading={guardando}
            iconLeft={<Check className="h-4 w-4" aria-hidden="true" />}
          >
            Guardar reprogramación
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
