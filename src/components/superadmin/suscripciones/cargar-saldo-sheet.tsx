"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Crown, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { formatearArs } from "@/lib/suscripcion";
import {
  cargarSaldoNegocio,
  type NegocioAdmin,
  type ResultadoCargarSaldo,
} from "@/lib/suscripcionNube";
import {
  mensajeErrorSaldo,
  validarComprobante,
  validarMontoArs,
} from "./panelHelpers";

/**
 * Hoja "Cargar saldo": monto en ARS (> 0) y comprobante opcional.
 *
 * La RPC suma el saldo y extiende el vencimiento 30 días. Al volver ok, el
 * panel refresca la lista y arma el recibo de pago.
 */

export interface CargarSaldoSheetProps {
  negocio: NegocioAdmin | null;
  onClose: () => void;
  onSuccess: (
    resultado: ResultadoCargarSaldo,
    monto: number,
  ) => void | Promise<void>;
}

export function CargarSaldoSheet({
  negocio,
  onClose,
  onSuccess,
}: CargarSaldoSheetProps) {
  const [monto, setMonto] = useState("");
  const [comprobante, setComprobante] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Cada negocio arranca el formulario limpio.
  useEffect(() => {
    if (!negocio) return;
    setMonto("");
    setComprobante("");
    setError(null);
    setGuardando(false);
  }, [negocio?.id]);

  const cerrar = () => {
    if (!guardando) onClose();
  };

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!negocio) return;

    // Defensa extra (Enter en el input): un Founder no se recarga.
    if (negocio.suscripcion.esLifetime) {
      setError(mensajeErrorSaldo("es_founder"));
      return;
    }

    const montoValidado = validarMontoArs(monto);
    if (!montoValidado.ok) {
      setError(montoValidado.error ?? "Revisá el monto.");
      return;
    }

    const comprobanteValidado = validarComprobante(comprobante);
    if (!comprobanteValidado.ok) {
      setError(comprobanteValidado.error ?? "Revisá el comprobante.");
      return;
    }

    setGuardando(true);
    setError(null);

    const resultado = await cargarSaldoNegocio(
      negocio.id,
      montoValidado.monto,
      comprobanteValidado.url,
    );

    setGuardando(false);

    if (!resultado.ok) {
      if (resultado.error) {
        console.warn("[saldo] no se pudo cargar:", resultado.error);
      }
      setError(mensajeErrorSaldo(resultado.motivo));
      return;
    }

    await onSuccess(resultado, montoValidado.monto);
  };

  const esFounder = negocio?.suscripcion.esLifetime === true;

  return (
    <Sheet
      open={Boolean(negocio)}
      onClose={cerrar}
      size="sm"
      title="Cargar saldo"
      description={
        negocio
          ? `${negocio.nombreNegocio} · saldo actual ${formatearArs(
              negocio.suscripcion.saldoDisponible,
            )}`
          : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="form-cargar-saldo"
            loading={guardando}
            disabled={esFounder}
            iconLeft={<Wallet className="h-4 w-4" />}
          >
            Cargar saldo
          </Button>
        </>
      }
    >
      <form id="form-cargar-saldo" onSubmit={guardar} className="space-y-4">
        {esFounder ? (
          <p
            role="status"
            className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/60 px-3 py-2.5 text-sm text-ink"
          >
            <Crown
              className="mt-0.5 h-4 w-4 shrink-0 text-amber"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>
              Este negocio es <strong>Founder</strong>: tiene licencia gratis de
              por vida y no requiere (ni admite) recarga de saldo. Si necesitás
              cobrarle, primero quitale la licencia desde Negocios.
            </span>
          </p>
        ) : null}
        <Field
          label="Monto en ARS"
          htmlFor="saldo-monto"
          required
          hint="Se suma al saldo prepago y extiende el vencimiento 30 días."
        >
          <Input
            id="saldo-monto"
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={monto}
            onChange={(evento) => setMonto(evento.target.value)}
            placeholder="10"
            autoComplete="off"
            disabled={esFounder}
            required
          />
        </Field>

        <Field
          label="Comprobante (opcional)"
          htmlFor="saldo-comprobante"
          hint="Link al comprobante de la transferencia (Drive, foto, etc.)."
        >
          <Input
            id="saldo-comprobante"
            type="url"
            value={comprobante}
            onChange={(evento) => setComprobante(evento.target.value)}
            placeholder="https://..."
            autoComplete="off"
            disabled={esFounder}
          />
        </Field>

        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft/50 px-3 py-2 text-sm text-danger"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{error}</span>
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}
