"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { Download, MessageCircle, PencilLine, RefreshCw } from "lucide-react";
import {
  compartirReciboWhatsApp,
  descargarRecibo,
  generarImagenRecibo,
  guardarTemaRecibo,
  leerTemaRecibo,
  TEMAS_RECIBO,
  type ReciboData,
  type TemaRecibo,
  type TipoComprobante,
} from "@/lib/receiptGenerator";
import { useToast } from "@/components/ui/toast";
import { useSettings } from "@/hooks/useData";
import { cn } from "@/lib/utils";

export type ReciboConTipo = ReciboData & { tipo: TipoComprobante };

interface ReciboPreviewModalProps {
  open: boolean;
  onClose: () => void;
  recibo: ReciboConTipo | null;
  onReciboGenerado?: (blob: Blob) => void;
}

/**
 * Único componente de comprobantes de la app.
 *
 * Genera la imagen apenas se abre, permite editar nombre/notas/método y ofrece
 * WhatsApp + descarga. Se usa para pagos, venta inicial, estado de cuenta y
 * cuenta cancelada, evitando lógica duplicada en las pantallas.
 */
export function ReciboPreviewModal({
  open,
  onClose,
  recibo,
  onReciboGenerado,
}: ReciboPreviewModalProps) {
  const { toast } = useToast();
  const { settings, isLoading: cargandoPerfil } = useSettings();
  const perfilRef = useRef(settings);
  perfilRef.current = settings;
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [editando, setEditando] = useState(false);
  const [clienteNombre, setClienteNombre] = useState("");
  const [notas, setNotas] = useState("");
  const [metodoPago, setMetodoPago] = useState("efectivo");
  const [tema, setTema] = useState<TemaRecibo>("elegante");
  // Descarta resultados viejos si el usuario cambia de tema muy rápido.
  const solicitudRef = useRef(0);

  // Sincroniza el formulario con el comprobante entrante.
  useEffect(() => {
    if (!recibo) return;
    setClienteNombre(recibo.clienteNombre ?? "");
    setNotas(recibo.notas ?? "");
    setMetodoPago(recibo.metodoPago ?? "efectivo");
    setEditando(false);
  }, [recibo]);

  // URL del blob controlada para no filtrar memoria.
  const previewUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const datosFinales = useCallback((): ReciboConTipo | null => {
    if (!recibo) return null;
    return {
      ...recibo,
      clienteNombre: clienteNombre.trim() || recibo.clienteNombre || "Cliente",
      notas: notas.trim() || undefined,
      metodoPago: metodoPago || recibo.metodoPago,
    };
  }, [recibo, clienteNombre, notas, metodoPago]);

  /** Suma los datos del perfil (foto, negocio, contacto) al comprobante. */
  const conPerfil = useCallback((datos: ReciboConTipo): ReciboConTipo => {
    const perfil = perfilRef.current;
    return {
      ...datos,
      nombreNegocio:
        datos.nombreNegocio ||
        perfil.negocioNombre ||
        perfil.perfilNombre ||
        "Paula M control",
      negocioTelefono: datos.negocioTelefono || perfil.negocioTelefono,
      negocioEmail: datos.negocioEmail || perfil.perfilEmail,
      negocioDireccion: datos.negocioDireccion || perfil.perfilDireccion,
      negocioFoto: datos.negocioFoto || perfil.perfilFoto,
      vendedorNombre: datos.vendedorNombre || perfil.perfilNombre,
    };
  }, []);

  const generarCon = useCallback(
    async (datos: ReciboConTipo, temaElegido: TemaRecibo) => {
      const solicitud = ++solicitudRef.current;
      setGenerando(true);
      setError(null);
      try {
        const resultado = await generarImagenRecibo(conPerfil(datos), temaElegido);
        // Si mientras tanto se pidió otro tema, ignoramos este resultado.
        if (solicitud !== solicitudRef.current) return;
        setBlob(resultado);
        onReciboGenerado?.(resultado);
      } catch (e: unknown) {
        if (solicitud !== solicitudRef.current) return;
        console.error("[recibo] generación falló", e);
        setError(e instanceof Error ? e.message : "No pudimos generar el comprobante.");
      } finally {
        if (solicitud === solicitudRef.current) setGenerando(false);
      }
    },
    [onReciboGenerado, conPerfil],
  );

  const generar = useCallback(async () => {
    const datos = datosFinales();
    if (datos) await generarCon(datos, tema);
  }, [datosFinales, generarCon, tema]);

  // Genera al abrir con los datos originales y el último diseño guardado.
  // Lee el tema directo de storage para no depender del orden de los efectos.
  useEffect(() => {
    if (!open || !recibo || cargandoPerfil) return;
    const temaGuardado = leerTemaRecibo();
    setTema(temaGuardado);
    setBlob(null);
    setError(null);
    void generarCon(recibo, temaGuardado);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, recibo?.comprobanteId, cargandoPerfil]);

  const aplicarTema = (nuevo: TemaRecibo) => {
    setTema(nuevo);
    guardarTemaRecibo(nuevo);
    if (!recibo) return;
    setBlob(null);
    void generarCon(recibo, nuevo);
  };

  const aplicarCambios = async () => {
    setEditando(false);
    setBlob(null);
    await generar();
  };

  const compartir = async () => {
    const datos = datosFinales();
    if (!datos || !blob) return;
    try {
      const resultado = await compartirReciboWhatsApp(datos, blob);
      if (resultado === "compartido") {
        toast({ title: "Compartido", description: "El comprobante se compartió.", tone: "success" });
      } else if (resultado === "whatsapp") {
        toast({
          title: "Abriendo WhatsApp",
          description: "La imagen no se adjunta automáticamente en este navegador.",
          tone: "info",
        });
      }
    } catch {
      toast({
        title: "No pudimos compartir",
        description: "Probá de nuevo o descargá el comprobante.",
        tone: "error",
      });
    }
  };

  const descargar = async () => {
    const datos = datosFinales();
    if (!datos) return;
    try {
      const archivo = blob ?? (await generarImagenRecibo(conPerfil(datos), tema));
      if (!blob) setBlob(archivo);
      await descargarRecibo(archivo, datos.comprobanteId);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "No pudimos descargar el comprobante.");
    }
  };

  if (!open || !recibo) return null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Comprobante"
      description="Revisá, editá y enviá el comprobante."
      size="md"
    >
      <div className="space-y-4">
        {/* Selector de diseño */}
        <div>
          <p className="eyebrow mb-2">Diseño del comprobante</p>
          <div
            role="radiogroup"
            aria-label="Diseño del comprobante"
            className="grid grid-cols-3 gap-2"
          >
            {TEMAS_RECIBO.map((opcion) => {
              const activo = tema === opcion.id;
              return (
                <button
                  key={opcion.id}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  aria-label={`${opcion.nombre}: ${opcion.descripcion}`}
                  onClick={() => aplicarTema(opcion.id)}
                  className={cn(
                    "focus-ring rounded-lg border p-2 text-left transition-colors duration-[var(--dur)] ease-paper",
                    activo
                      ? "border-accent bg-accent-soft/60"
                      : "border-line hover:bg-surface-2",
                  )}
                >
                  <span className="flex gap-1" aria-hidden="true">
                    <span
                      className="h-4 w-4 rounded-full border border-black/10"
                      style={{ background: opcion.fondo }}
                    />
                    <span
                      className="h-4 w-4 rounded-full border border-black/10"
                      style={{ background: opcion.tarjeta }}
                    />
                    <span
                      className="h-4 w-4 rounded-full border border-black/10"
                      style={{ background: opcion.acento }}
                    />
                  </span>
                  <span
                    className={cn(
                      "mt-2 block text-xs font-semibold",
                      activo ? "text-accent" : "text-ink",
                    )}
                  >
                    {opcion.nombre}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vista previa */}
        <div className="rounded-lg border border-line bg-surface-2/60 p-2 sm:p-3">
          {generando ? (
            <div
              className="flex min-h-[240px] w-full items-center justify-center gap-2 text-sm text-ink-3"
              role="status"
            >
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              Generando comprobante…
            </div>
          ) : error ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-3 text-center">
              <p className="text-sm text-danger" role="alert">
                {error}
              </p>
              <Button variant="outline" size="sm" onClick={generar} loading={generando}>
                Reintentar
              </Button>
            </div>
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt="Vista previa del comprobante"
              className="mx-auto block max-h-[52vh] w-auto max-w-full object-contain"
            />
          ) : (
            <div className="flex min-h-[200px] items-center justify-center text-sm text-ink-3">
              Preparando vista previa…
            </div>
          )}
        </div>

        {/* Edición opcional */}
        {editando ? (
          <div className="space-y-3 rounded-lg border border-line p-3">
            <Field label="Nombre del cliente" htmlFor="recibo-cliente">
              <Input
                id="recibo-cliente"
                value={clienteNombre}
                onChange={(e) => setClienteNombre(e.target.value)}
                placeholder="Nombre del cliente"
              />
            </Field>

            <div>
              <label className="mb-1 block text-sm font-medium text-ink" htmlFor="recibo-notas">
                Notas (opcional)
              </label>
              <textarea
                id="recibo-notas"
                rows={2}
                className="focus-ring w-full resize-none rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-3"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Observaciones…"
              />
            </div>

            {recibo.tipo === "pago" ? (
              <div>
                <label className="mb-1 block text-sm font-medium text-ink" htmlFor="recibo-metodo">
                  Método de pago
                </label>
                <select
                  id="recibo-metodo"
                  className="focus-ring w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
                  value={metodoPago}
                  onChange={(e) => setMetodoPago(e.target.value)}
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                </select>
              </div>
            ) : null}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="primary" onClick={aplicarCambios} loading={generando} className="sm:flex-1">
                Aplicar y generar
              </Button>
              <Button variant="ghost" onClick={() => setEditando(false)} className="sm:w-auto">
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditando(true)}
            iconLeft={<PencilLine className="h-4 w-4" aria-hidden="true" />}
            className="w-full sm:w-auto"
          >
            Editar datos
          </Button>
        )}

        {/* Acciones principales */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="primary"
            fullWidth
            onClick={compartir}
            disabled={!blob || generando}
            iconLeft={<MessageCircle className="h-4 w-4" aria-hidden="true" />}
            className="min-h-12"
          >
            Enviar por WhatsApp
          </Button>
          <Button
            variant="outline"
            fullWidth
            onClick={descargar}
            disabled={generando}
            iconLeft={<Download className="h-4 w-4" aria-hidden="true" />}
            className="min-h-12"
          >
            Descargar
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
