"use client";

import { useState } from "react";
import { Download, QrCode } from "lucide-react";

import { Button } from "@/components/ui/button";

export interface CodigoQrProps {
  /** URL pública a codificar en el QR. */
  url: string;
  /** Nombre base del archivo descargado. */
  nombreArchivo?: string;
  /** Tamaño visible del QR en px. */
  size?: number;
}

/**
 * Código QR de la landing pública con descarga en PNG.
 *
 * Se genera con un servicio de QR (el contenido es la URL pública, no datos
 * privados). La descarga se hace con `fetch` + blob para forzar el archivo; si
 * el navegador bloquea CORS, se abre la imagen en una pestaña para guardarla.
 */
export function CodigoQr({ url, nombreArchivo = "qr-landing", size = 168 }: CodigoQrProps) {
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState("");
  const [imagenError, setImagenError] = useState(false);

  const fuente = `https://api.qrserver.com/v1/create-qr-code/?size=1024x1024&margin=16&data=${encodeURIComponent(
    url,
  )}`;

  const descargar = async () => {
    setDescargando(true);
    setError("");
    try {
      const respuesta = await fetch(fuente);
      if (!respuesta.ok) throw new Error("No pudimos generar el QR.");
      const blob = await respuesta.blob();
      const objectUrl = URL.createObjectURL(blob);
      const enlace = document.createElement("a");
      enlace.href = objectUrl;
      enlace.download = `${nombreArchivo}-qr.png`;
      document.body.appendChild(enlace);
      enlace.click();
      document.body.removeChild(enlace);
      URL.revokeObjectURL(objectUrl);
    } catch {
      // Fallback: abrir la imagen para guardarla a mano.
      window.open(fuente, "_blank", "noopener,noreferrer");
      setError("Si no se descargó, guardá la imagen que se abrió en otra pestaña.");
    } finally {
      setDescargando(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-line bg-surface-2/50 p-4 text-center">
      <div className="flex items-center gap-2 text-sm font-semibold text-ink">
        <QrCode className="h-4 w-4 text-accent" aria-hidden="true" />
        Código QR de tu página
      </div>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      {imagenError ? (
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line bg-surface px-4 text-center"
          style={{ width: size, height: size }}
        >
          <QrCode className="h-7 w-7 text-ink-3" aria-hidden="true" />
          <p className="text-xs text-ink-2">
            No pudimos cargar el QR.
          </p>
          <a
            href={fuente}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-accent underline-offset-4 hover:underline"
          >
            Abrir imagen del QR
          </a>
        </div>
      ) : (
        <img
          src={fuente}
          alt="Código QR de la landing pública"
          width={size}
          height={size}
          loading="lazy"
          onError={() => setImagenError(true)}
          className="rounded-md border border-line bg-white p-2"
        />
      )}

      {imagenError ? (
        <a
          href={fuente}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-ink-3 underline-offset-4 hover:underline"
        >
          También podés abrirlo en otra pestaña
        </a>
      ) : null}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => void descargar()}
        loading={descargando}
        className="gap-2"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        Descargar QR
      </Button>

      {error ? <p className="text-xs text-amber">{error}</p> : null}
    </div>
  );
}
