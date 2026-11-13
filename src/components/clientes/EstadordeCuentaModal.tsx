"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Send, Download, FileText } from "lucide-react";
import { generarImagenRecibo, descargarRecibo, compartirReciboWhatsApp, type ReciboData, type TipoComprobante } from "@/lib/receiptGenerator";
import { useToast } from "@/components/ui/toast";

interface EstadoCuentaCliente {
  cliente: {
    id: string;
    nombre: string;
    telefono?: string | null;
  };
  saldoTotal: number;
  cuotasPagadas: number;
  cuotasPendientes: number;
  cuotasVencidas: number;
  proximasCuotas: Array<{
    numero: number;
    monto: number;
    vencimiento: string;
  }>;
  historialRecientes: Array<{
    producto: string;
    total: number;
    fechaCompra: string;
    cuotas: number;
  }>;
}

interface EstadoCuentaModalProps {
  open: boolean;
  onClose: () => void;
  cliente?: EstadoCuentaCliente;
}

export function EstadoCuentaModal({
  open,
  onClose,
  cliente,
}: EstadoCuentaModalProps) {
  const { toast } = useToast();
  const [generando, setGenerando] = useState(false);
  const [blobRecibo, setBlobRecibo] = useState<Blob | null>(null);

  if (!cliente) return null;

  const prepararDatosRecibo = (): ReciboData => {
    const historialText = cliente.historialRecientes
      .slice(0, 3)
      .map(c => `${c.producto} $${c.total}`)
      .join(" | ");

    return {
      clienteNombre: cliente.cliente.nombre,
      clienteTelefono: cliente.cliente.telefono,
      comprobanteId: `estado-${cliente.cliente.id}-${Date.now()}`,
      montoPagado: 0,
      fechaPago: new Date().toISOString(),
      metodoPago: "ESTADO DE CUENTA",
      notas: historialText || "Sin compras recientes",
    };
  };

  const generarEstadoCuenta = async () => {
    if (!cliente) return;

    setGenerando(true);
    try {
      const datos = prepararDatosRecibo();
      const blob = await generarImagenRecibo(datos as ReciboData & { tipo: "estado_de_cuenta" });
      setBlobRecibo(blob);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Error al generar";
      toast({ title: "Error", description: msg, tone: "error" });
    } finally {
      setGenerando(false);
    }
  };

  const compartir = async () => {
    if (!blobRecibo || !cliente) return;

    const datos = prepararDatosRecibo();
    const resultado = await compartirReciboWhatsApp(datos as ReciboData & { tipo: "estado_de_cuenta" }, blobRecibo);

    if (resultado === "compartido") {
      toast({ title: "Compartido", description: "Estado de cuenta enviado por WhatsApp", tone: "success" });
    }
  };

  const descargar = () => {
    if (!blobRecibo || !cliente) return;
    const datos = prepararDatosRecibo();
    descargarRecibo(blobRecibo, datos.comprobanteId);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Estado de cuenta" description={`Estado actual de ${cliente.cliente.nombre}`}>
      <div className="space-y-6">
        {/* Resumen del cliente */}
        <div className="space-y-3">
          <h3 className="font-medium text-ink">Resumen de cuenta</h3>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-lg border border-line bg-surface p-4">
              <p className="text-xs text-ink-3">Saldo total</p>
              <p className="text-2xl font-bold tabular text-ink">
                ${cliente.saldoTotal.toFixed(2)}
              </p>
            </div>

            <div className="rounded-lg border border-line bg-surface p-4">
              <p className="text-xs text-ink-3">Cuotas pendientes</p>
              <p className="text-2xl font-bold tabular text-ink">
                {cliente.cuotasPendientes}
              </p>
            </div>

            <div className="rounded-lg border border-line bg-surface p-4">
              <p className="text-xs text-ink-3">Cuotas vencidas</p>
              <p className="text-2xl font-bold tabular text-ink">
                {cliente.cuotasVencidas}
              </p>
            </div>

            <div className="rounded-lg border border-line bg-surface p-4">
              <p className="text-xs text-ink-3">Cuotas pagadas</p>
              <p className="text-2xl font-bold tabular text-ink">
                {cliente.cuotasPagadas}
              </p>
            </div>
          </div>
        </div>

        {/* Compras recientes */}
        {cliente.historialRecientes.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-medium text-ink">Compras recientes</h3>
            <div className="space-y-2">
              {cliente.historialRecientes.map((compra, idx) => (
                <div key={idx} className="flex justify-between items-center rounded-lg border border-line bg-surface p-3">
                  <div>
                    <p className="font-medium text-ink">{compra.producto}</p>
                    <p className="text-sm text-ink-3">
                      {compra.fechaCompra} • {compra.cuotas} cuotas
                    </p>
                  </div>
                  <span className="tabular text-ink">${compra.total}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Próximas cuotas */}
        {cliente.proximasCuotas.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-medium text-ink">Próximas cuotas</h3>
            <div className="space-y-2">
              {cliente.proximasCuotas.map((cuota) => (
                <div key={cuota.numero} className="flex justify-between items-center rounded-lg border border-line bg-surface p-3">
                  <div>
                    <p className="font-medium text-ink">Cuota {cuota.numero}</p>
                    <p className="text-sm text-ink-3">Vence: {cuota.vencimiento}</p>
                  </div>
                  <span className="tabular text-ink">${cuota.monto}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Botones */}
        <div className="flex gap-2">
          <Button
            onClick={() => {
              generarEstadoCuenta();
            }}
            disabled={generando}
            className="flex-1"
          >
            <FileText className="h-4 w-4 mr-2" />
            Generar estado
          </Button>

          <Button
            variant="outline"
            onClick={generarEstadoCuenta}
            disabled={generando}
            className="flex-1"
          >
            <Download className="h-4 w-4 mr-2" />
            Descargar
          </Button>

          <Button
            variant="ghost"
            onClick={onClose}
            disabled={generando}
          >
            Cerrar
          </Button>
        </div>
      </div>
    </Sheet>
  );
}