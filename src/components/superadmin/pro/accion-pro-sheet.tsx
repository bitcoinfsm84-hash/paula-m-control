"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, ShieldCheck, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { formatDateShort } from "@/lib/format";
import {
  mensajeErrorPro,
  type ModoAccionPro,
} from "@/lib/proCupos";
import { cancelarPro, reembolsarPro } from "@/lib/proCuposNube";
import type { NegocioPro } from "@/lib/resumenPro";
import { formatearArs } from "@/lib/suscripcion";

/**
 * Confirmación de reembolso de garantía o cancelación sin permanencia.
 * Ambas acciones las ejecuta SuperAdmin; la RPC valida y deja auditoría.
 */
export function AccionProSheet({
  negocio,
  modo,
  onClose,
  onSuccess,
}: {
  negocio: NegocioPro | null;
  modo: ModoAccionPro;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}) {
  const { toast } = useToast();
  const [motivo, setMotivo] = useState("");
  const [comprobante, setComprobante] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const esReembolso = modo === "reembolso";

  useEffect(() => {
    setMotivo(esReembolso ? "Garantía de 20 días" : "Baja solicitada por el comercio");
    setComprobante("");
    setError(null);
    setGuardando(false);
  }, [negocio?.negocioId, modo, esReembolso]);

  const cerrar = () => {
    if (!guardando) onClose();
  };

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!negocio) return;

    if (!motivo.trim()) {
      setError("Escribí un motivo para dejar registro.");
      return;
    }

    setGuardando(true);
    setError(null);

    const resultado = esReembolso
      ? await reembolsarPro(negocio.negocioId, motivo, comprobante)
      : await cancelarPro(negocio.negocioId, motivo);

    setGuardando(false);

    if (!resultado.ok) {
      setError(mensajeErrorPro(resultado.motivo));
      return;
    }

    if (esReembolso) {
      const monto = Number(resultado.montoReembolsado);
      toast({
        title: "Reembolso registrado",
        description: Number.isFinite(monto) && monto > 0
          ? `Se devuelven ${formatearArs(monto)} y el acceso Pro se corta ahora.`
          : "El reembolso quedó registrado y el acceso Pro se cortó.",
        tone: "success",
      });
    } else {
      toast({
        title: "Plan cancelado",
        description: resultado.accesoHasta
          ? `Mantiene el acceso hasta el ${formatDateShort(resultado.accesoHasta)}.`
          : "La baja quedó registrada.",
        tone: "success",
      });
    }

    await onSuccess();
  };

  const accesoHasta = negocio?.fechaVisibleHasta
    ? formatDateShort(negocio.fechaVisibleHasta)
    : null;

  return (
    <Sheet
      open={Boolean(negocio)}
      onClose={cerrar}
      size="sm"
      title={esReembolso ? "Reembolsar primer mes" : "Cancelar plan"}
      description={
        negocio
          ? `${negocio.nombreNegocio}${
              negocio.cupoNumero !== null ? ` · cupo #${negocio.cupoNumero}` : ""
            }`
          : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={cerrar} disabled={guardando}>
            Volver
          </Button>
          <Button
            type="submit"
            form="form-accion-pro"
            variant="danger"
            loading={guardando}
            iconLeft={
              esReembolso ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <XCircle className="h-4 w-4" />
              )
            }
          >
            {esReembolso ? "Confirmar reembolso" : "Confirmar cancelación"}
          </Button>
        </>
      }
    >
      <form id="form-accion-pro" onSubmit={guardar} className="space-y-4">
        <div className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2.5 text-sm text-ink-2">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p>
            {esReembolso
              ? `Se devuelve un mes prorrateado del primer pago${
                  negocio?.ultimoPago
                    ? ` (${formatearArs(negocio.ultimoPago.montoArs)} de referencia)`
                    : ""
                }. El acceso Pro se corta al aprobar y la landing se despublica.`
              : `El comercio mantiene el acceso hasta ${
                  accesoHasta ?? "el fin del período visible"
                } y no se renueva automáticamente.`}
          </p>
        </div>

        <Field
          label="Motivo"
          htmlFor="accion-pro-motivo"
          hint="Queda en la auditoría de la suscripción."
          required
        >
          <Textarea
            id="accion-pro-motivo"
            rows={3}
            value={motivo}
            onChange={(evento) => setMotivo(evento.target.value)}
            required
          />
        </Field>

        {esReembolso ? (
          <Field
            label="Comprobante de la devolución (opcional)"
            htmlFor="accion-pro-comprobante"
            hint="Link al comprobante de la transferencia de vuelta."
          >
            <Input
              id="accion-pro-comprobante"
              type="url"
              value={comprobante}
              onChange={(evento) => setComprobante(evento.target.value)}
              placeholder="https://..."
              autoComplete="off"
            />
          </Field>
        ) : null}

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
