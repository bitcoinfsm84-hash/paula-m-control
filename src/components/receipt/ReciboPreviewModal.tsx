"use client";

import { useState, useEffect } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/input";
import { Send, Download, Edit } from "lucide-react";
import { generarImagenRecibo, descargarRecibo, compartirReciboWhatsApp, type ReciboData, type TipoComprobante } from "@/lib/receiptGenerator";
import { useToast } from "@/components/ui/toast";

interface ReciboPreviewModalProps {
  open: boolean;
  onClose: () => void;
  reciboData: ReciboData | null;
  tipo: TipoComprobante;
  onReciboGenerado?: (blob: Blob) => void;
}

export function ReciboPreviewModal({
  open,
  onClose,
  reciboData,
  tipo,
  onReciboGenerado,
}: ReciboPreviewModalProps) {
  const { toast } = useToast();
  const [generando, setGenerando] = useState(false);
  const [blobRecibo, setBlobRecibo] = useState<Blob | null>(null);
  const [mostrarPreview, setMostrarPreview] = useState(false);
  const [dataEditable, setDataEditable] = useState<Partial<Omit<ReciboData, 'notas'>> & {notas?: string}>({});

  // Cargar datos editables cuando cambie reciboData
  useEffect(() => {
    if (reciboData) {
      setDataEditable({ ...reciboData, notas: reciboData.notas ?? "" });
      setMostrarPreview(false);
      setBlobRecibo(null);
    }
  }, [reciboData]);

  // Generar el recibo cuando se aceptan los cambios
  const generarRecibo = async () => {
    if (!reciboData) return;

    setGenerando(true);
    try {
      const datosFinales: ReciboData & { tipo: TipoComprobante } = {
        ...reciboData,
        ...dataEditable,
        clienteNombre: dataEditable.clienteNombre ?? reciboData.clienteNombre ?? "",
        notas: (dataEditable as any).notas?.trim() ?? undefined,
        tipo: tipo,
      };

      const blob = await generarImagenRecibo(datosFinales);
      setBlobRecibo(blob);
      onReciboGenerado?.(blob);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Error al generar el recibo";
      toast({ title: "Error", description: msg, tone: "error" });
    } finally {
      setGenerando(false);
    }
  };

  const compartir = async () => {
    if (!blobRecibo || !reciboData) return;

    const resultado = await compartirReciboWhatsApp({
      ...reciboData,
      ...dataEditable,
      clienteNombre: dataEditable.clienteNombre ?? reciboData.clienteNombre ?? "",
      notas: (dataEditable as any).notas?.trim() ?? undefined,
      tipo: tipo,
    }, blobRecibo);

    if (resultado === "compartido") {
      toast({ title: "Compartido", description: "El comprobante se compartió correctamente", tone: "success" });
    }
  };

  const descargar = () => {
    if (!blobRecibo || !reciboData) return;
    descargarRecibo(blobRecibo, reciboData.comprobanteId);
  };

  if (!open || !reciboData) return null;

  return (
    <Sheet open={open} onClose={onClose} title="Vista previa del comprobante" description="Editá y enviá el comprobante antes de enviarlo.">
      <div className="space-y-4">
        {/* Formulario de edición */}
        <div className="space-y-3">
          <Field label="Nombre del cliente" htmlFor="cliente-editable">
            <Input
              id="cliente-editable"
              value={dataEditable.clienteNombre ?? reciboData.clienteNombre ?? ""}
              onChange={(e) => setDataEditable({ ...dataEditable, clienteNombre: e.target.value })}
              placeholder="Nombre del cliente"
            />
          </Field>

          <div>
            <label className="block text-sm font-medium text-ink mb-1" htmlFor="notas-editable">
              Notas (opcional)
            </label>
            <textarea
              id="notas-editable"
              rows={2}
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:ring-2 focus:ring-accent focus:border-accent resize-none"
              value={(dataEditable as any).notas ?? reciboData.notas ?? ""}
              onChange={(e) => setDataEditable({ ...dataEditable, notas: e.target.value })}
              placeholder="Observaciones..."
            />
          </div>

          {tipo === "pago" && reciboData.totalCuotas && reciboData.totalCuotas > 1 && (
            <div>
              <label className="block text-sm font-medium text-ink mb-1" htmlFor="estado-pago">
                Estado del pago
              </label>
              <select
                id="estado-pago"
                className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
                value={dataEditable.metodoPago ?? "efectivo"}
                onChange={(e) => setDataEditable({ ...dataEditable, metodoPago: e.target.value })}
              >
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="regular">Regular</option>
                <option value="adelantado">Adelantado</option>
                <option value="parcial">Pago parcial</option>
              </select>
            </div>
          )}
        </div>

        {/* Botones de acción */}
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setMostrarPreview(false);
            }}
            disabled={generando}
          >
            <Edit className="h-4 w-4 mr-2" />
            Generar vista previa
          </Button>

          <Button
            variant="outline"
            onClick={generarRecibo}
            disabled={generando || mostrarPreview}
          >
            <Download className="h-4 w-4 mr-2" />
            Generar imagen
          </Button>

          <Button
            onClick={onClose}
            variant="ghost"
            disabled={generando}
          >
            Cancelar
          </Button>
        </div>

        {/* Preview de la imagen */}
        {mostrarPreview && blobRecibo && (
          <div className="space-y-3">
            <h3 className="font-medium text-ink">Vista previa del comprobante</h3>
            <div className="relative aspect-[4/5] w-full max-w-sm overflow-hidden rounded-lg border border-line bg-surface">
              <img
                src={URL.createObjectURL(blobRecibo)}
                alt="Vista previa del comprobante"
                className="h-full w-full object-contain p-4"
              />
            </div>

            <div className="flex gap-2">
              <Button
                onClick={compartir}
                className="flex-1"
                disabled={generando}
              >
                <Send className="h-4 w-4 mr-2" />
                Enviar por WhatsApp
              </Button>
              <Button
                onClick={descargar}
                variant="outline"
                className="flex-1"
                disabled={generando}
              >
                <Download className="h-4 w-4 mr-2" />
                Descargar
              </Button>
            </div>
          </div>
        )}

        {/* Vista previa instantánea */}
        {!mostrarPreview && !blobRecibo && open && (
          <div className="flex items-center justify-center py-8 text-center">
            <div className="text-ink-3">
              <Edit className="h-8 w-8 mx-auto mb-2" />
              <p>Completa los datos y generá el comprobante para ver la vista previa</p>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}