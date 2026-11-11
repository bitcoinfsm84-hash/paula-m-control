"use client";

import React, { useState } from "react";
import confetti from "canvas-confetti";
import { 
  CheckCircle2, 
  X, 
  MessageCircle, 
  Download, 
  DollarSign, 
  CreditCard, 
  Banknote,
  Sparkles
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { registrarPagoCuotaLocal, useBusinessProfile } from "@/hooks/useData";
import { generarImagenRecibo, compartirReciboWhatsApp, type ReciboData } from "@/lib/receiptGenerator";
import type { Cuota, MetodoPago } from "@/types/models";

interface RegistrarPagoModalProps {
  cuota: (Cuota & { clienteNombre?: string; clienteTelefono?: string; totalCuotas?: number }) | null;
  onClose: () => void;
  onSuccess?: () => void;
}

export function RegistrarPagoModal({
  cuota,
  onClose,
  onSuccess,
}: RegistrarPagoModalProps) {
  const { profile } = useBusinessProfile();
  const [metodoPago, setMetodoPago] = useState<MetodoPago>("efectivo");
  const [monto, setMonto] = useState<number>(cuota?.monto || 0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pagoExitoso, setPagoExitoso] = useState<ReciboData | null>(null);
  const [receiptBlob, setReceiptBlob] = useState<Blob | null>(null);

  if (!cuota) return null;

  const handleConfirmarCobro = async () => {
    try {
      setIsSubmitting(true);
      const res = await registrarPagoCuotaLocal({
        cuotaId: cuota.id,
        monto: Number(monto),
        metodoPago,
      });

      // Disparar confetti de celebración
      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.7 },
        colors: ["#10b981", "#059669", "#34d399", "#fbbf24"],
      });

      // Preparar datos del recibo
      const reciboData: ReciboData = {
        nombreNegocio: profile.negocio_nombre || "CrediControl",
        clienteNombre: cuota.clienteNombre || "Clienta",
        clienteTelefono: cuota.clienteTelefono,
        numeroCuota: cuota.numero_cuota,
        totalCuotas: cuota.totalCuotas || cuota.numero_cuota,
        montoPagado: Number(monto),
        fechaPago: new Date(),
        metodoPago: metodoPago,
        saldoRestante: 0,
        comprobanteId: res.pago.id,
      };

      // Generar imagen del recibo en segundo plano
      const blob = await generarImagenRecibo(reciboData);
      setReceiptBlob(blob);
      setPagoExitoso(reciboData);

      if (onSuccess) onSuccess();
    } catch (err) {
      console.error("Error al registrar pago:", err);
      alert("Hubo un error al registrar el pago.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDescargarRecibo = () => {
    if (!receiptBlob) return;
    const url = URL.createObjectURL(receiptBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `recibo-cuota-${cuota.numero_cuota}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-background rounded-t-3xl sm:rounded-3xl border border-border shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        {/* Cabecera del modal */}
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">
                {pagoExitoso ? "¡Pago Confirmado!" : "Registrar Pago"}
              </h3>
              <p className="text-xs text-muted-foreground">
                {cuota.clienteNombre}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-muted-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Vista cuando el pago ya fue confirmado con éxito */}
        {pagoExitoso ? (
          <div className="space-y-4 py-2 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-md">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div className="space-y-1">
              <h4 className="text-xl font-extrabold text-foreground">
                {formatCurrency(pagoExitoso.montoPagado)}
              </h4>
              <p className="text-xs text-emerald-600 font-bold">
                ✓ Cobro registrado correctamente
              </p>
              <p className="text-xs text-muted-foreground">
                Cuota {pagoExitoso.numeroCuota} de {pagoExitoso.totalCuotas} • {pagoExitoso.metodoPago.toUpperCase()}
              </p>
            </div>

            {/* Acciones de comprobante */}
            <div className="space-y-2 pt-2">
              <Button
                onClick={() => compartirReciboWhatsApp(pagoExitoso, receiptBlob || undefined)}
                className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md gap-2"
              >
                <MessageCircle className="w-5 h-5" />
                Enviar Recibo por WhatsApp
              </Button>

              <Button
                variant="outline"
                onClick={handleDescargarRecibo}
                className="w-full h-10 text-xs font-semibold gap-1.5"
              >
                <Download className="w-4 h-4" />
                Descargar Comprobante en Imagen
              </Button>

              <Button
                variant="ghost"
                onClick={onClose}
                className="w-full text-xs text-muted-foreground"
              >
                Cerrar
              </Button>
            </div>
          </div>
        ) : (
          /* Formulario de registro de pago */
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-border flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Cuota a cobrar</p>
                <p className="text-sm font-bold text-foreground">
                  Cuota {cuota.numero_cuota}
                </p>
              </div>
              <Badge variant="warning" className="text-xs">
                Vence Hoy
              </Badge>
            </div>

            {/* Monto recibido */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Monto Abonado ($)
              </label>
              <Input
                type="number"
                value={monto}
                onChange={(e) => setMonto(Number(e.target.value))}
                className="text-lg font-bold text-foreground h-12"
              />
            </div>

            {/* Método de pago */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Método de Cobro
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMetodoPago("efectivo")}
                  className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-semibold transition-all ${
                    metodoPago === "efectivo"
                      ? "border-primary bg-primary/10 text-primary font-bold ring-1 ring-primary"
                      : "border-border text-muted-foreground hover:bg-slate-50 dark:hover:bg-slate-900"
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                  Efectivo
                </button>
                <button
                  type="button"
                  onClick={() => setMetodoPago("transferencia")}
                  className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-semibold transition-all ${
                    metodoPago === "transferencia"
                      ? "border-primary bg-primary/10 text-primary font-bold ring-1 ring-primary"
                      : "border-border text-muted-foreground hover:bg-slate-50 dark:hover:bg-slate-900"
                  }`}
                >
                  <CreditCard className="w-4 h-4" />
                  Transferencia
                </button>
              </div>
            </div>

            {/* Botón de confirmación */}
            <div className="pt-2">
              <Button
                onClick={handleConfirmarCobro}
                disabled={isSubmitting || monto <= 0}
                className="w-full h-12 text-sm font-bold bg-emerald-600 hover:bg-emerald-700 shadow-md gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isSubmitting ? "Registrando..." : `Confirmar Cobro de ${formatCurrency(monto)}`}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
