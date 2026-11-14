"use client";

import { useMemo, useRef, useState } from "react";
import { Download, MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import {
  capturarNodoPng,
  compartirImagenWhatsApp,
  descargarBlob,
} from "@/lib/captura";
import { formatDateShort, formatDateTime } from "@/lib/format";
import { formatearUsd, type PlanSuscripcion } from "@/lib/suscripcion";
import type { NegocioAdmin } from "@/lib/suscripcionNube";
import {
  mensajeReciboPago,
  nombreArchivoRecibo,
  numeroRecibo,
} from "./panelHelpers";

/**
 * Recibo de pago de una carga de saldo.
 *
 * Se dibuja como un comprobante (papel cálido y tipografía de la app) y se
 * captura con `capturarNodoPng` para mandarlo por WhatsApp o descargarlo. El
 * nodo capturado tiene colores fijos de "papel claro" para que el recibo se vea
 * igual de día y de noche.
 */

export interface ReciboPago {
  negocio: NegocioAdmin;
  monto: number;
  saldoDisponible: number;
  fechaVencimiento: string | null;
  plan: PlanSuscripcion | null;
  fecha: Date;
}

export interface ReciboSheetProps {
  recibo: ReciboPago | null;
  onClose: () => void;
}

const PAPEL = "#fcfaf5";
const TINTA = "#191712";
const TINTA_2 = "#57534a";
const TINTA_3 = "#857f72";
const LINEA = "#ddd6c7";
const LINEA_FUERTE = "#c7bea9";
const ACENTO = "#0c5c46";
const SUPERFICIE_2 = "#f0ece1";

export function ReciboSheet({ recibo, onClose }: ReciboSheetProps) {
  const { toast } = useToast();
  const nodoRef = useRef<HTMLDivElement>(null);
  const [capturando, setCapturando] = useState<"whatsapp" | "descargar" | null>(
    null,
  );

  const numero = useMemo(
    () => (recibo ? numeroRecibo(recibo.fecha, recibo.negocio.id) : ""),
    [recibo],
  );
  const nombreArchivo = useMemo(
    () =>
      recibo ? nombreArchivoRecibo(recibo.negocio.slug, numero) : "recibo.png",
    [recibo, numero],
  );

  const capturar = async (): Promise<Blob> => {
    const nodo = nodoRef.current;
    if (!nodo) throw new Error("El recibo todavía no está listo.");
    return capturarNodoPng(nodo, { escala: 2, fondo: "#fbf8f2" });
  };

  const cerrar = () => {
    if (!capturando) onClose();
  };

  const enviarWhatsapp = async () => {
    if (!recibo || capturando) return;

    setCapturando("whatsapp");
    try {
      const blob = await capturar();
      const resultado = await compartirImagenWhatsApp({
        blob,
        telefono: recibo.negocio.dueno.telefono,
        texto: mensajeReciboPago({
          negocioNombre: recibo.negocio.nombreNegocio,
          monto: recibo.monto,
          saldoDisponible: recibo.saldoDisponible,
          fechaVencimiento: recibo.fechaVencimiento,
          planNombre: recibo.plan?.nombre ?? null,
        }),
        nombreArchivo,
      });

      if (resultado === "compartido") {
        toast({
          title: "Recibo compartido",
          description: "Se abrió el menú para mandarlo por WhatsApp.",
          tone: "success",
        });
      } else if (resultado === "cancelado") {
        toast({
          title: "No se compartió",
          description: "El recibo sigue abierto por si querés intentar de nuevo.",
          tone: "info",
        });
      } else {
        toast({
          title: "Imagen descargada",
          description:
            "Adjuntala en el WhatsApp que se abrió para mandar el recibo.",
          tone: "info",
        });
      }
    } catch (fallo) {
      console.warn("[recibo] no se pudo generar para WhatsApp:", fallo);
      toast({
        title: "No pudimos generar el recibo",
        description:
          "Probá de nuevo; si sigue fallando, descargá la imagen desde este panel.",
        tone: "error",
      });
    } finally {
      setCapturando(null);
    }
  };

  const descargar = async () => {
    if (!recibo || capturando) return;

    setCapturando("descargar");
    try {
      const blob = await capturar();
      descargarBlob(blob, nombreArchivo);
      toast({
        title: "Recibo descargado",
        description: nombreArchivo,
        tone: "success",
      });
    } catch (fallo) {
      console.warn("[recibo] no se pudo descargar:", fallo);
      toast({
        title: "No pudimos generar el recibo",
        description: "Probá de nuevo en unos segundos.",
        tone: "error",
      });
    } finally {
      setCapturando(null);
    }
  };

  return (
    <Sheet
      open={Boolean(recibo)}
      onClose={cerrar}
      size="md"
      title="Recibo de pago"
      description="Guardalo o compartilo por WhatsApp con el dueño del negocio."
      footer={
        <>
          <Button variant="ghost" onClick={cerrar} disabled={Boolean(capturando)}>
            Cerrar
          </Button>
          <Button
            variant="outline"
            onClick={() => void descargar()}
            loading={capturando === "descargar"}
            disabled={Boolean(capturando)}
            iconLeft={<Download className="h-4 w-4" />}
          >
            Descargar imagen
          </Button>
          <Button
            onClick={() => void enviarWhatsapp()}
            loading={capturando === "whatsapp"}
            disabled={Boolean(capturando)}
            iconLeft={<MessageCircle className="h-4 w-4" />}
          >
            Enviar por WhatsApp
          </Button>
        </>
      }
    >
      {recibo ? (
        <div className="space-y-3">
          {/* Nodo real que se captura a PNG. */}
          <div
            ref={nodoRef}
            className="mx-auto w-full max-w-[460px] overflow-hidden rounded-[10px]"
            style={{
              backgroundColor: PAPEL,
              color: TINTA,
              border: `1px solid ${LINEA}`,
              fontFamily: "var(--receipt-body)",
            }}
          >
            <div className="space-y-5 p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p
                    className="text-[10px] font-semibold uppercase tracking-[0.2em]"
                    style={{ color: ACENTO }}
                  >
                    Paula M control
                  </p>
                  <p className="mt-1 text-[11px]" style={{ color: TINTA_3 }}>
                    Suscripciones y billetera
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className="text-[20px] font-semibold leading-none"
                    style={{
                      color: ACENTO,
                      fontFamily: "var(--receipt-display)",
                    }}
                  >
                    Recibo
                  </p>
                  <p
                    className="mt-1 font-mono text-[10px]"
                    style={{ color: TINTA_3 }}
                  >
                    {numero}
                  </p>
                </div>
              </div>

              <div style={{ borderTop: `1px dashed ${LINEA_FUERTE}` }} />

              <div>
                <p
                  className="text-[10px] font-semibold uppercase tracking-[0.18em]"
                  style={{ color: TINTA_3 }}
                >
                  Recibo de pago
                </p>
                <p
                  className="mt-1 text-[26px] font-semibold leading-tight"
                  style={{
                    color: TINTA,
                    fontFamily: "var(--receipt-display)",
                  }}
                >
                  Carga de saldo prepago
                </p>
                <p
                  className="mt-1 font-mono text-[11px]"
                  style={{ color: TINTA_3 }}
                >
                  {formatDateTime(recibo.fecha.toISOString())}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[12px] leading-snug">
                <div className="col-span-2">
                  <dt style={{ color: TINTA_3 }}>Negocio</dt>
                  <dd className="font-semibold" style={{ color: TINTA }}>
                    {recibo.negocio.nombreNegocio}
                    {recibo.negocio.slug ? (
                      <span style={{ color: TINTA_3 }}>
                        {" "}
                        · /catalogo/{recibo.negocio.slug}
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: TINTA_3 }}>Dueño</dt>
                  <dd className="font-medium" style={{ color: TINTA }}>
                    {recibo.negocio.dueno.nombre ?? "Sin nombre"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt style={{ color: TINTA_3 }}>Email</dt>
                  <dd
                    className="break-all font-medium"
                    style={{ color: TINTA }}
                  >
                    {recibo.negocio.dueno.email ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: TINTA_3 }}>Plan</dt>
                  <dd className="font-medium" style={{ color: TINTA }}>
                    {recibo.plan?.nombre ?? "Sin plan"}
                  </dd>
                </div>
                <div>
                  <dt style={{ color: TINTA_3 }}>Medio</dt>
                  <dd className="font-medium" style={{ color: TINTA }}>
                    Saldo prepago
                  </dd>
                </div>
              </dl>

              <div
                className="rounded-md px-4 py-3.5"
                style={{
                  backgroundColor: SUPERFICIE_2,
                  border: `1px solid ${LINEA}`,
                }}
              >
                <p
                  className="text-[10px] font-semibold uppercase tracking-[0.18em]"
                  style={{ color: TINTA_3 }}
                >
                  Monto abonado
                </p>
                <p
                  className="mt-1 text-[32px] font-semibold leading-none"
                  style={{
                    color: ACENTO,
                    fontFamily: "var(--receipt-display)",
                  }}
                >
                  {formatearUsd(recibo.monto)}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 text-[12px]">
                <div>
                  <p
                    className="uppercase tracking-[0.14em]"
                    style={{ color: TINTA_3 }}
                  >
                    Saldo disponible
                  </p>
                  <p
                    className="mt-0.5 text-[16px] font-semibold"
                    style={{
                      color: TINTA,
                      fontFamily: "var(--receipt-display)",
                    }}
                  >
                    {formatearUsd(recibo.saldoDisponible)}
                  </p>
                </div>
                <div>
                  <p
                    className="uppercase tracking-[0.14em]"
                    style={{ color: TINTA_3 }}
                  >
                    Nuevo vencimiento
                  </p>
                  <p
                    className="mt-0.5 text-[16px] font-semibold"
                    style={{
                      color: TINTA,
                      fontFamily: "var(--receipt-display)",
                    }}
                  >
                    {recibo.fechaVencimiento
                      ? formatDateShort(recibo.fechaVencimiento)
                      : "—"}
                  </p>
                </div>
              </div>

              <div style={{ borderTop: `1px dashed ${LINEA_FUERTE}` }} />

              <div className="flex items-end justify-between gap-4">
                <p
                  className="text-[10px] leading-relaxed"
                  style={{ color: TINTA_3 }}
                >
                  Recibo interno de carga de saldo. No válido como factura.
                  <br />
                  ¡Gracias! — Paula M control
                </p>
                <span
                  className="shrink-0 rounded px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
                  style={{
                    border: `1.5px solid ${ACENTO}`,
                    color: ACENTO,
                    transform: "rotate(-3deg)",
                  }}
                >
                  Pagado
                </span>
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-ink-3">
            La imagen se genera con fondo papel y no incluye datos internos de la
            libreta.
          </p>
          <p className="text-center text-xs text-ink-3">
            <span style={{ color: TINTA_2 }}>Dueño:</span>{" "}
            {recibo.negocio.dueno.telefono
              ? "el recibo se abre en el WhatsApp del número registrado."
              : "el dueño no tiene teléfono cargado: WhatsApp se abre para elegir el contacto."}
          </p>
        </div>
      ) : null}
    </Sheet>
  );
}
