"use client";

import { useEffect, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import {
  descargarPlaca,
  generarPlacaBlob,
  nombreArchivoPlaca,
  type DatosPlaca,
  type FormatoPlaca,
} from "@/lib/placa";
import { registrarEventoCatalogo } from "@/lib/traficoNube";

async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* permiso denegado: probamos fallback */
  }
  if (typeof document === "undefined") return false;
  try {
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * F2: placa para Historias (1080×1920) o Feed (1080×1080) + copiar link.
 *
 * Se genera **un formato por vez**. Si la imagen falla, la placa sale con
 * monograma (nunca bloquea la descarga). Compartir nativo solo si el navegador
 * soporta archivos (`navigator.canShare({ files })`).
 */
export function CompartirPlaca({
  open,
  onClose,
  datos,
  rutaCompartir,
  negocioSlug,
  productoId,
}: {
  open: boolean;
  onClose: () => void;
  datos: DatosPlaca;
  /** URL canónica relativa o absoluta (sin `vender=1`, con `ref` si aplica). */
  rutaCompartir: string;
  /** Slug del negocio para el contador anónimo de compartidos (Fase 83). */
  negocioSlug?: string | null;
  /** Producto compartido, para atribuir el compartir (Fase 108). */
  productoId?: string | null;
}) {
  const { toast } = useToast();
  const [formato, setFormato] = useState<FormatoPlaca | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (open) return;
    setFormato(null);
    setBlob(null);
    setPreview(null);
    setError("");
    setGenerando(false);
  }, [open]);

  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  useEffect(() => {
    if (!copiado) return;
    const timer = window.setTimeout(() => setCopiado(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copiado]);

  const elegir = async (elegido: FormatoPlaca) => {
    setFormato(elegido);
    setGenerando(true);
    setError("");
    const generado = await generarPlacaBlob(datos, elegido);
    setGenerando(false);
    if (!generado) {
      setError("No pudimos generar la placa. Probá de nuevo.");
      return;
    }
    setBlob(generado);
    setPreview(URL.createObjectURL(generado));
  };

  const nombreArchivo = () =>
    nombreArchivoPlaca(datos.nombre, formato ?? "historia");

  const descargar = () => {
    if (!blob) return;
    descargarPlaca(blob, nombreArchivo());
  };

  const compartir = async () => {
    if (!blob) return;
    const archivo = new File([blob], nombreArchivo(), { type: "image/png" });
    const nav = navigator as Navigator & {
      canShare?: (data: { files: File[] }) => boolean;
    };
    if (nav.canShare?.({ files: [archivo] })) {
      try {
        await nav.share({
          files: [archivo],
          title: datos.nombre,
          text: datos.nombre,
        });
        void registrarEventoCatalogo(
          negocioSlug,
          "click_compartir",
          productoId,
        );
        return;
      } catch {
        /* cancelado o no soportado: seguimos con el aviso */
      }
    }
    toast({
      title: "Compartir no disponible",
      description: "Descargá la placa y subila a tu historia o feed.",
      tone: "info",
    });
  };

  const copiar = async () => {
    const absoluta =
      typeof window !== "undefined"
        ? new URL(rutaCompartir, window.location.origin).toString()
        : rutaCompartir;
    const ok = await copiarTexto(absoluta);
    if (ok) {
      setCopiado(true);
      void registrarEventoCatalogo(
        negocioSlug,
        "click_compartir",
        productoId,
      );
      toast({ title: "Link copiado", tone: "success" });
    } else {
      toast({
        title: "No pudimos copiar",
        description: "Copiá el link a mano.",
        tone: "error",
      });
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Compartir"
      description="Elegí un formato para descargar o compartir."
    >
      <div className="space-y-4">
        {!formato ? (
          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => void elegir("historia")}
              className="focus-ring flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-left transition hover:border-line-strong"
            >
              <span>
                <span className="block text-sm font-semibold text-ink">
                  Historias / Estados
                </span>
                <span className="block text-xs text-ink-2">
                  Vertical 1080 × 1920
                </span>
              </span>
              <span className="text-xs font-semibold text-accent">
                Elegir
              </span>
            </button>
            <button
              type="button"
              onClick={() => void elegir("feed")}
              className="focus-ring flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-left transition hover:border-line-strong"
            >
              <span>
                <span className="block text-sm font-semibold text-ink">Feed</span>
                <span className="block text-xs text-ink-2">
                  Cuadrado 1080 × 1080
                </span>
              </span>
              <span className="text-xs font-semibold text-accent">
                Elegir
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {generando ? (
              <p className="text-sm text-ink-3">Generando placa…</p>
            ) : preview ? (
              <img
                src={preview}
                alt="Vista previa de la placa"
                className="mx-auto max-h-[58vh] w-auto rounded-md border border-line"
              />
            ) : null}

            {error ? (
              <p role="alert" className="text-sm font-medium text-danger">
                {error}
              </p>
            ) : null}

            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="primary"
                onClick={descargar}
                disabled={!blob || generando}
                iconLeft={<Download className="h-4 w-4" aria-hidden="true" />}
              >
                Descargar
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void compartir()}
                disabled={!blob || generando}
                iconLeft={<Share2 className="h-4 w-4" aria-hidden="true" />}
              >
                Compartir
              </Button>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormato(null);
                setBlob(null);
                setPreview(null);
                setError("");
              }}
            >
              Elegir otro formato
            </Button>
          </div>
        )}

        <div className="border-t border-line pt-3">
          <p className="text-sm font-medium text-ink-2">Link del catálogo</p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-surface-2 px-2 py-2 text-xs text-ink">
              {rutaCompartir}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void copiar()}
              iconLeft={<Copy className="h-4 w-4" aria-hidden="true" />}
              className="shrink-0"
            >
              {copiado ? "¡Copiado!" : "Copiar link"}
            </Button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
