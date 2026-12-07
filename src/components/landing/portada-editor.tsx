"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Crop, ImagePlus, LoaderCircle, RotateCw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { subirImagenLanding } from "@/lib/imagenLanding";
import { limitesPortada } from "@/lib/portadaRecorte";

type TipoPortada = "pc" | "movil";

const MEDIDAS: Record<
  TipoPortada,
  {
    label: string;
    ancho: number;
    alto: number;
    minAncho: number;
    minAlto: number;
    aspect: string;
    hint: string;
  }
> = {
  pc: {
    label: "Portada PC",
    ancho: 1600,
    alto: 900,
    minAncho: 1200,
    minAlto: 675,
    aspect: "16 / 9",
    hint: "1600 × 900 px (16:9) · mínimo 1200 × 675 · JPG, PNG o WebP · hasta 5 MB.",
  },
  movil: {
    label: "Portada móvil",
    ancho: 1080,
    alto: 1350,
    minAncho: 720,
    minAlto: 900,
    aspect: "4 / 5",
    hint: "1080 × 1350 px (4:5) · mínimo 720 × 900 · JPG, PNG o WebP · hasta 5 MB.",
  },
};

interface PortadaEditorProps {
  tipo: TipoPortada;
  actual: string;
  negocioId: string | null;
  onCambiar: (url: string) => void;
}

interface ImagenEditor {
  elemento: HTMLImageElement;
  objectUrl: string | null;
}

function dibujarPortada(
  ctx: CanvasRenderingContext2D,
  imagen: HTMLImageElement,
  ancho: number,
  alto: number,
  zoom: number,
  rotacion: number,
  offsetX: number,
  offsetY: number,
) {
  const grados = ((rotacion % 360) + 360) % 360;
  const rotada = grados === 90 || grados === 270;
  const anchoBase = rotada ? imagen.naturalHeight : imagen.naturalWidth;
  const altoBase = rotada ? imagen.naturalWidth : imagen.naturalHeight;
  const escala = Math.max(ancho / anchoBase, alto / altoBase) * zoom;

  ctx.clearRect(0, 0, ancho, alto);
  ctx.save();
  ctx.translate(ancho / 2 + offsetX * ancho, alto / 2 + offsetY * alto);
  ctx.rotate((grados * Math.PI) / 180);
  ctx.scale(escala, escala);
  ctx.drawImage(
    imagen,
    -imagen.naturalWidth / 2,
    -imagen.naturalHeight / 2,
  );
  ctx.restore();
}

function limitesOffset(
  imagen: HTMLImageElement,
  ancho: number,
  alto: number,
  zoom: number,
  rotacion: number,
) {
  return limitesPortada(imagen, ancho, alto, zoom, rotacion);
}

function cargarImagen(url: string, crossOrigin: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const imagen = new Image();
    if (crossOrigin) imagen.crossOrigin = "anonymous";
    imagen.onload = () => resolve(imagen);
    imagen.onerror = () => reject(new Error("No pudimos leer la imagen."));
    imagen.src = url;
  });
}

export function PortadaEditor({
  tipo,
  actual,
  negocioId,
  onCambiar,
}: PortadaEditorProps) {
  const medidas = MEDIDAS[tipo];
  const [error, setError] = useState("");
  const [urlTexto, setUrlTexto] = useState(
    actual.startsWith("data:image/") ? "" : actual,
  );
  const [editor, setEditor] = useState<ImagenEditor | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotacion, setRotacion] = useState(0);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [subiendo, setSubiendo] = useState(false);
  const [cargando, setCargando] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const arrastre = useRef<{
    x: number;
    y: number;
    pointerId: number;
  } | null>(null);

  useEffect(() => {
    setUrlTexto(actual.startsWith("data:image/") ? "" : actual);
  }, [actual]);

  useEffect(() => {
    return () => {
      if (editor?.objectUrl) URL.revokeObjectURL(editor.objectUrl);
    };
  }, [editor?.objectUrl]);

  useEffect(() => {
    if (!editor || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    dibujarPortada(
      ctx,
      editor.elemento,
      canvas.width,
      canvas.height,
      zoom,
      rotacion,
      offsetX,
      offsetY,
    );
  }, [editor, offsetX, offsetY, zoom, rotacion]);

  useEffect(() => {
    if (!editor) return;
    const limit = limitesOffset(
      editor.elemento,
      canvasRef.current?.width ?? 800,
      canvasRef.current?.height ?? 510,
      zoom,
      rotacion,
    );
    setOffsetX((valor) => Math.max(-limit.x, Math.min(limit.x, valor)));
    setOffsetY((valor) => Math.max(-limit.y, Math.min(limit.y, valor)));
  }, [editor, zoom, rotacion]);

  useEffect(() => {
    if (!editor) return;
    const alEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") cerrarEditor();
    };
    window.addEventListener("keydown", alEscape);
    return () => window.removeEventListener("keydown", alEscape);
  }, [editor]);

  const abrirArchivo = (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0];
    evento.target.value = "";
    if (!archivo) return;
    setError("");

    if (!archivo.type.startsWith("image/")) {
      setError("Elegí un archivo JPG, PNG o WebP.");
      return;
    }
    if (archivo.size > 5 * 1024 * 1024) {
      setError("La imagen es muy grande: usá un archivo de hasta 5 MB.");
      return;
    }

    const objectUrl = URL.createObjectURL(archivo);
    setCargando(true);
    void cargarImagen(objectUrl, false)
      .then((elemento) => {
        setEditor({ elemento, objectUrl });
        setZoom(1);
        setRotacion(0);
        setOffsetX(0);
        setOffsetY(0);
      })
      .catch(() => {
        URL.revokeObjectURL(objectUrl);
        setError("No pudimos abrir esa imagen.");
      })
      .finally(() => setCargando(false));
  };

  const abrirExistente = () => {
    if (!actual || actual.startsWith("data:image/")) {
      setError("Esta portada vieja está en el dispositivo. Volvé a subirla para ajustarla.");
      return;
    }
    setError("");
    setCargando(true);
    void cargarImagen(actual, true)
      .then((elemento) => {
        setEditor({ elemento, objectUrl: null });
        setZoom(1);
        setRotacion(0);
        setOffsetX(0);
        setOffsetY(0);
      })
      .catch(() => {
        setError("No pudimos abrir la portada actual. Probá subirla de nuevo.");
      })
      .finally(() => setCargando(false));
  };

  const cerrarEditor = () => {
    if (editor?.objectUrl) URL.revokeObjectURL(editor.objectUrl);
    setEditor(null);
    setCargando(false);
    setSubiendo(false);
  };

  const iniciarArrastre = (evento: ReactPointerEvent<HTMLCanvasElement>) => {
    // En mouse sólo arrastramos con el botón principal.
    if (evento.pointerType === "mouse" && evento.button !== 0) return;
    evento.preventDefault();
    evento.stopPropagation();
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrastre.current = {
      x: evento.clientX,
      y: evento.clientY,
      pointerId: evento.pointerId,
    };
  };

  const mover = (evento: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!arrastre.current || !canvasRef.current) return;
    if (arrastre.current.pointerId !== evento.pointerId) return;
    evento.preventDefault();

    const rect = canvasRef.current.getBoundingClientRect();
    const dx = (evento.clientX - arrastre.current.x) / rect.width;
    const dy = (evento.clientY - arrastre.current.y) / rect.height;
    arrastre.current = {
      x: evento.clientX,
      y: evento.clientY,
      pointerId: evento.pointerId,
    };
    const limit = limitesOffset(
      editor!.elemento,
      canvasRef.current.width,
      canvasRef.current.height,
      zoom,
      rotacion,
    );
    setOffsetX((valor) => Math.max(-limit.x, Math.min(limit.x, valor + dx)));
    setOffsetY((valor) => Math.max(-limit.y, Math.min(limit.y, valor + dy)));
  };

  const terminarArrastre = (evento: ReactPointerEvent<HTMLCanvasElement>) => {
    if (evento.currentTarget.hasPointerCapture(evento.pointerId)) {
      evento.currentTarget.releasePointerCapture(evento.pointerId);
    }
    arrastre.current = null;
  };

  const confirmar = async () => {
    if (!editor) return;
    setError("");
    setSubiendo(true);

    try {
      const salida = document.createElement("canvas");
      salida.width = medidas.ancho;
      salida.height = medidas.alto;
      const ctx = salida.getContext("2d");
      if (!ctx) throw new Error("No pudimos preparar el recorte.");
      dibujarPortada(
        ctx,
        editor.elemento,
        salida.width,
        salida.height,
        zoom,
        rotacion,
        offsetX,
        offsetY,
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        salida.toBlob(resolve, "image/jpeg", 0.86),
      );
      if (!blob) throw new Error("No pudimos generar la imagen recortada.");

      const archivo = new File([blob], `portada-${tipo}.jpg`, {
        type: "image/jpeg",
      });
      const subida = await subirImagenLanding(archivo, negocioId);
      if (!subida.ok || !subida.url || subida.local) {
        throw new Error(
          subida.error ??
            "La portada necesita Supabase Storage para tener una URL pública.",
        );
      }

      onCambiar(subida.url);
      cerrarEditor();
    } catch (fallo) {
      setError(
        fallo instanceof Error
          ? fallo.message
          : "No pudimos procesar la portada.",
      );
    } finally {
      setSubiendo(false);
    }
  };

  const usarUrl = () => {
    const url = urlTexto.trim();
    if (url && !/^https?:\/\//i.test(url)) {
      setError("Pegá una URL http(s) válida o subí una imagen.");
      return;
    }
    setError("");
    onCambiar(url);
  };

  const principal = actual || "";
  const proporcion = tipo === "pc" ? 16 / 9 : 4 / 5;

  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface-2/30 p-3">
      <div>
        <p className="text-sm font-semibold text-ink">{medidas.label}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
          {medidas.hint}
        </p>
      </div>

      {principal ? (
        <div
          className="overflow-hidden rounded-md border border-line bg-surface-2"
          style={{ aspectRatio: medidas.aspect }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={principal}
            alt={`Vista previa de ${medidas.label.toLowerCase()}`}
            className="h-full w-full object-cover"
          />
        </div>
      ) : (
        <div
          className="grid place-items-center rounded-md border border-dashed border-line bg-surface-2/50 text-xs text-ink-3"
          style={{ aspectRatio: medidas.aspect }}
        >
          {tipo === "movil"
            ? "Sin imagen propia: se usará la portada de PC."
            : "Todavía no cargaste una portada."}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={abrirArchivo}
          className="sr-only"
          aria-label={`Subir ${medidas.label}`}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => inputRef.current?.click()}
          loading={cargando}
          iconLeft={<ImagePlus className="h-3.5 w-3.5" />}
        >
          Subir imagen
        </Button>
        {principal ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={abrirExistente}
              disabled={cargando}
              iconLeft={<Crop className="h-3.5 w-3.5" />}
            >
              Ajustar
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onCambiar("")}
            >
              Quitar
            </Button>
          </>
        ) : null}
      </div>

      <div className="flex gap-2">
        <Input
          value={urlTexto}
          onChange={(evento) => setUrlTexto(evento.target.value)}
          onKeyDown={(evento) => {
            if (evento.key === "Enter") {
              evento.preventDefault();
              usarUrl();
            }
          }}
          placeholder="O pegá una URL https://…"
          aria-label={`URL de ${medidas.label}`}
          inputMode="url"
          autoComplete="off"
        />
        <Button type="button" variant="outline" size="sm" onClick={usarUrl}>
          Usar URL
        </Button>
      </div>

      {principal.startsWith("data:image/") ? (
        <p className="text-[11px] text-ink-3">
          La portada está cargada desde el dispositivo. Volvé a subirla para
          guardarla como URL pública.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}

      {editor ? (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-ink/70 p-3 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`portada-editor-${tipo}`}
        >
          <div className="w-full max-w-2xl rounded-xl border border-line bg-paper p-4 shadow-sheet">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id={`portada-editor-${tipo}`} className="font-semibold text-ink">
                  Ajustar {medidas.label.toLowerCase()}
                </h2>
                <p className="mt-1 text-xs text-ink-3">
                  Arrastrá para mover, usá el zoom y rotá en pasos de 90°.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={cerrarEditor}
                aria-label="Cerrar editor"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div
              className="mt-4 overflow-hidden rounded-lg border border-line bg-surface-2"
              style={{ aspectRatio: String(proporcion), touchAction: "none" }}
            >
              <canvas
                ref={canvasRef}
                width={800}
                height={Math.round(800 / proporcion)}
                onPointerDown={iniciarArrastre}
                onPointerMove={mover}
                onPointerUp={terminarArrastre}
                onPointerCancel={terminarArrastre}
                onLostPointerCapture={() => {
                  arrastre.current = null;
                }}
                onContextMenu={(evento) => evento.preventDefault()}
                style={{ touchAction: "none", userSelect: "none" }}
                className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
                aria-label="Área de recorte de portada"
              />
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
              <label className="text-xs font-medium text-ink-2">
                Zoom
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  value={zoom}
                  onChange={(evento) => setZoom(Number(evento.target.value))}
                  className="mt-2 w-full accent-accent"
                />
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRotacion((valor) => (valor + 90) % 360)}
                iconLeft={<RotateCw className="h-3.5 w-3.5" />}
              >
                Rotar 90°
              </Button>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={cerrarEditor}>
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => void confirmar()}
                loading={subiendo}
                iconLeft={<Crop className="h-4 w-4" />}
              >
                Aplicar recorte
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
