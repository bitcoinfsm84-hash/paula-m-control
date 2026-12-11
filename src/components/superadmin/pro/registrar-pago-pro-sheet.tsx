"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Copy, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { useConfiguracionCobro } from "@/hooks/useConfiguracionCobro";
import { useContadorPro } from "@/hooks/useContadorPro";
import { formatDateShort } from "@/lib/format";
import { mensajeCobro } from "@/lib/mensajeCobro";
import {
  mensajeErrorPro,
  planLabelPro,
  precioMensualSugeridoPro,
  referenciaPagoPro,
  sugerirMontoPro,
} from "@/lib/proCupos";
import { registrarPagoPro } from "@/lib/proCuposNube";
import type { NegocioPro } from "@/lib/resumenPro";

const DIAS = [30, 90, 180, 365] as const;

/**
 * Registro de pago manual Pro.
 *
 * Prellena el monto (precio pactado o próximo cupo), el alias vigente y una
 * referencia de conciliación. Al confirmar llama `contratar_plan_pro`; la
 * aprobación real y el cupo los resuelve la RPC.
 */
export function RegistrarPagoProSheet({
  negocio,
  onClose,
  onSuccess,
}: {
  negocio: NegocioPro | null;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}) {
  const { toast } = useToast();
  const cobro = useConfiguracionCobro();
  const { contador } = useContadorPro(Boolean(negocio));

  const [dias, setDias] = useState<number>(30);
  const [monto, setMonto] = useState("");
  const [alias, setAlias] = useState("");
  const [comprobante, setComprobante] = useState("");
  const [referencia, setReferencia] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!negocio) return;
    setDias(30);
    setComprobante("");
    setError(null);
    setGuardando(false);
    setMonto(
      String(
        sugerirMontoPro(
          precioMensualSugeridoPro(negocio, contador?.precioArs ?? null),
          30,
        ),
      ),
    );
    setAlias(cobro.alias ?? "");
    setReferencia(referenciaPagoPro(negocio.slug, negocio.cupoNumero) ?? "");
  }, [negocio?.negocioId]);

  useEffect(() => {
    if (!negocio) return;
    setMonto(
      String(
        sugerirMontoPro(
          precioMensualSugeridoPro(negocio, contador?.precioArs ?? null),
          dias,
        ),
      ),
    );
  }, [dias, negocio?.negocioId, contador?.precioArs]);

  useEffect(() => {
    if (!negocio) return;
    setAlias((actual) => actual || cobro.alias || "");
  }, [cobro.alias, negocio?.negocioId]);

  const planLabel = planLabelPro(negocio?.planCodigo ?? null);
  const esAlta =
    Boolean(negocio) &&
    negocio?.planCodigo !== "pro" &&
    negocio?.planCodigo !== "premium";
  const montoNumero = Number(monto.replace(",", "."));
  const mensaje = negocio
    ? mensajeCobro({
        comercio: negocio.nombreNegocio,
        slug: negocio.slug,
        cuenta: negocio.duenoEmail,
        plan: planLabel,
        cupo: negocio.cupoNumero,
        tramo: negocio.tramo,
        monto: Number.isFinite(montoNumero) ? montoNumero : null,
        alias,
        cbu: cobro.cbu,
        vence:
          negocio.planCodigo !== "freemium" && negocio.fechaVisibleHasta
            ? formatDateShort(negocio.fechaVisibleHasta)
            : null,
        referencia,
        garantia: esAlta,
        sinPermanencia: true,
      })
    : "";

  const cerrar = () => {
    if (!guardando) onClose();
  };

  const copiarMensaje = async () => {
    try {
      await navigator.clipboard.writeText(mensaje);
      toast({ title: "Mensaje copiado", tone: "success" });
    } catch {
      toast({
        title: "No pudimos copiar",
        description: "Seleccioná el texto y copialo a mano.",
        tone: "error",
      });
    }
  };

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!negocio) return;

    if (!Number.isFinite(montoNumero) || montoNumero <= 0) {
      setError("El monto debe ser mayor a cero.");
      return;
    }

    const url = comprobante.trim();
    if (url && !/^https?:\/\//i.test(url)) {
      setError("El comprobante debe ser un link http(s).");
      return;
    }

    setGuardando(true);
    setError(null);

    const resultado = await registrarPagoPro({
      negocioId: negocio.negocioId,
      dias,
      monto: montoNumero,
      alias,
      comprobanteUrl: url,
      referencia,
    });

    setGuardando(false);

    if (!resultado.ok) {
      setError(mensajeErrorPro(resultado.motivo));
      return;
    }

    toast({
      title: "Pago registrado",
      description: [
        resultado.cupoNumero !== null && resultado.cupoNumero !== undefined
          ? `Cupo #${resultado.cupoNumero}`
          : null,
        resultado.tramo !== null && resultado.tramo !== undefined
          ? `tramo ${resultado.tramo}`
          : null,
        resultado.fechaVisibleHasta
          ? `vence ${formatDateShort(resultado.fechaVisibleHasta)}`
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
      tone: "success",
    });

    await onSuccess();
  };

  return (
    <Sheet
      open={Boolean(negocio)}
      onClose={cerrar}
      size="md"
      title="Registrar pago Pro"
      description={
        negocio
          ? `${negocio.nombreNegocio} · ${planLabel}${
              negocio.cupoNumero !== null ? ` · cupo #${negocio.cupoNumero}` : ""
            }`
          : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="form-pago-pro"
            loading={guardando}
            iconLeft={<Wallet className="h-4 w-4" />}
          >
            Registrar pago
          </Button>
        </>
      }
    >
      <form id="form-pago-pro" onSubmit={guardar} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Período" htmlFor="pago-pro-dias">
            <Select
              id="pago-pro-dias"
              value={dias}
              onChange={(evento) => setDias(Number(evento.target.value))}
            >
              {DIAS.map((opcion) => (
                <option key={opcion} value={opcion}>
                  {opcion} días
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Monto en ARS"
            htmlFor="pago-pro-monto"
            hint="Sugerido por el precio del cupo; ajustalo si aplicás descuento."
            required
          >
            <Input
              id="pago-pro-monto"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={monto}
              onChange={(evento) => setMonto(evento.target.value)}
              required
            />
          </Field>
        </div>

        <Field
          label="Alias usado"
          htmlFor="pago-pro-alias"
          hint="Se guarda como snapshot en el pago. Si rotás la billetera, cambialo acá."
        >
          <Input
            id="pago-pro-alias"
            value={alias}
            onChange={(evento) => setAlias(evento.target.value)}
            placeholder="gadu.pagos"
            autoComplete="off"
          />
        </Field>

        {!cobro.alias ? (
          <p className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-xs text-ink-2">
            No hay alias configurado. Cargalo en{" "}
            <a href="/superadmin/configuracion" className="font-semibold underline">
              Configuración
            </a>{" "}
            para que el mensaje y el pago salgan completos.
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Comprobante (opcional)"
            htmlFor="pago-pro-comprobante"
            hint="Link al comprobante de la transferencia."
          >
            <Input
              id="pago-pro-comprobante"
              type="url"
              value={comprobante}
              onChange={(evento) => setComprobante(evento.target.value)}
              placeholder="https://..."
              autoComplete="off"
            />
          </Field>

          <Field
            label="Referencia"
            htmlFor="pago-pro-referencia"
            hint="Para conciliar la transferencia."
          >
            <Input
              id="pago-pro-referencia"
              value={referencia}
              onChange={(evento) => setReferencia(evento.target.value)}
              placeholder="CUPO-27-boutique"
              autoComplete="off"
            />
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink-2">
              Mensaje para el comercio
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void copiarMensaje()}
              iconLeft={<Copy className="h-4 w-4" />}
              disabled={!mensaje}
            >
              Copiar
            </Button>
          </div>
          <Textarea
            readOnly
            rows={7}
            value={mensaje}
            className="font-mono text-xs"
            aria-label="Mensaje de cobro Pro"
          />
        </div>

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
