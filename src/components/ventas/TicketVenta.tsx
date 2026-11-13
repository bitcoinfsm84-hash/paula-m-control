"use client";

import { useState } from "react";
import { generarImagenRecibo, descargarRecibo, compartirReciboWhatsApp, type ReciboData, type TipoComprobante } from "@/lib/receiptGenerator";
import { Button } from "@/components/ui/button";
import { Banknote, Send, Download } from "lucide-react";

interface TicketVentaProps {
  venta: {
    id: string;
    total: number;
    interes: number;
    numero_cuotas: number;
    fecha_cuotas: string[];
    productos: { nombre: string; cantidad: number; precio: number }[];
    clienteNombre: string;
    clienteTelefono?: string | null;
  };
  onComprobanteCreado?: (blob: Blob) => void;
}

export function TicketVenta({ venta, onComprobanteCreado }: TicketVentaProps) {
  const [generando, setGenerando] = useState(false);
  const [blobRecibo, setBlobRecibo] = useState<Blob | null>(null);

  // Calcular intereses totales
  const totalInteres = venta.total * (venta.interes / 100);
  const totalConInteres = venta.total + totalInteres;

  // Preparar datos del recibo
  const prepararDatosRecibo = (): ReciboData & { tipo: TipoComprobante } => {
    return {
      clienteNombre: venta.clienteNombre,
      clienteTelefono: venta.clienteTelefono,
      comprobanteId: venta.id,
      montoPagado: 0, // No se ha pagado aún
      fechaPago: new Date().toISOString(),
      metodoPago: "CRÉDITO",
      producto: venta.productos.map(p => p.nombre).join(", "),
      totalVenta: totalConInteres,
      notas: undefined,
      numeroCuota: 1,
      totalCuotas: venta.numero_cuotas,
      tipo: "venta_inicial",
    };
  };

  const generarRecibo = async () => {
    if (!venta) return;

    setGenerando(true);
    try {
      const datos = prepararDatosRecibo();
      const blob = await generarImagenRecibo(datos);
      setBlobRecibo(blob);
      onComprobanteCreado?.(blob);
    } catch (e: unknown) {
      console.error("Error al generar recibo:", e);
    } finally {
      setGenerando(false);
    }
  };

  const compartir = async () => {
    if (!blobRecibo || !venta) return;

    const datos = prepararDatosRecibo();
    const resultado = await compartirReciboWhatsApp(datos, blobRecibo);

    if (resultado === "compartido") {
      console.log("Compartido correctamente");
    }
  };

  const descargar = () => {
    if (!blobRecibo || !venta) return;
    const datos = prepararDatosRecibo();
    descargarRecibo(blobRecibo, venta.id);
  };

  return (
    <div className="space-y-4">
      {/* Resumen de la venta */}
      <div className="rounded-lg border border-line bg-surface p-4">
        <h3 className="font-medium text-ink mb-3">Resumen de la venta</h3>

        <div className="space-y-2">
          <div className="flex justify-between">
            <span className="text-ink-2">Cliente:</span>
            <span className="text-ink font-medium">{venta.clienteNombre}</span>
          </div>

          <div className="flex justify-between">
            <span className="text-ink-2">Total sin interés:</span>
            <span className="text-ink font-medium">{totalConInteres > 0 ? `$${totalConInteres.toFixed(2)}` : "$0.00"}</span>
          </div>

          {venta.interes > 0 && (
            <div className="flex justify-between">
              <span className="text-ink-2">Interés ({venta.interes}%):</span>
              <span className="text-ink font-medium">$${totalInteres.toFixed(2)}</span>
            </div>
          )}

          <div className="border-t border-line pt-2">
            <div className="flex justify-between font-semibold">
              <span className="text-ink">Total a pagar:</span>
              <span className="text-accent">$${totalConInteres.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm text-ink-3">
              <span>{venta.numero_cuotas} cuotas</span>
              <span> $${totalConInteres / venta.numero_cuotas} cada una</span>
            </div>
          </div>
        </div>
      </div>

      {/* Cronograma de cuotas */}
      <div className="rounded-lg border border-line bg-surface p-4">
        <h4 className="font-medium text-ink mb-2">Cronograma de cuotas</h4>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {venta.fecha_cuotas.map((fecha, index) => (
            <div key={index} className="flex justify-between">
              <span className="text-ink-3">Cuota {index + 1}</span>
              <span className="text-ink">$${fecha}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Productos */}
      <div className="rounded-lg border border-line bg-surface p-4">
        <h4 className="font-medium text-ink mb-2">Productos</h4>
        <div className="space-y-1 text-sm">
          {venta.productos.map((producto, index) => (
            <div key={index} className="flex justify-between">
              <span className="text-ink-2">{producto.cantidad}× {producto.nombre}</span>
              <span className="text-ink">$${producto.precio * producto.cantidad}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Botones */}
      <div className="flex gap-2">
        <Button
          onClick={generarRecibo}
          disabled={generando}
          className="flex-1"
        >
          <Send className="h-4 w-4 mr-2" />
          Generar comprobante
        </Button>

        <Button
          variant="outline"
          onClick={async () => {
            await generarRecibo();
            if (blobRecibo) {
              const datos = prepararDatosRecibo();
              await compartirReciboWhatsApp(datos, blobRecibo);
            }
          }}
          disabled={generando}
          className="flex-1"
        >
          <Send className="h-4 w-4 mr-2" />
          Enviar por WhatsApp
        </Button>
      </div>
    </div>
  );
}