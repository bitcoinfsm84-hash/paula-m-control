/**
 * Captura de un nodo DOM a PNG y envío por WhatsApp (Fase 4).
 *
 * Lo usa el panel de superadmin para el recibo de pago: renderiza el recibo en
 * el DOM, lo captura con html2canvas (la misma librería que los comprobantes de
 * ventas) y lo comparte:
 *
 * 1. Web Share API con archivo (móvil/Chrome): abre el menú para elegir
 *    WhatsApp y adjunta la imagen.
 * 2. Fallback: descarga el PNG y abre `wa.me` con el texto para que la persona
 *    adjunte la imagen.
 *
 * Es client-only (usa `document` y html2canvas); no se testea con Node.
 */

type Html2CanvasFn = (
  elemento: HTMLElement,
  opciones?: Record<string, unknown>,
) => Promise<HTMLCanvasElement>;

let html2canvasMemo: Html2CanvasFn | null = null;

async function cargarHtml2Canvas(): Promise<Html2CanvasFn> {
  if (html2canvasMemo) return html2canvasMemo;
  const modulo = await import("html2canvas");
  html2canvasMemo = (modulo.default ?? modulo) as unknown as Html2CanvasFn;
  return html2canvasMemo;
}

export interface OpcionesCaptura {
  /** Escala de salida (2 = retina). */
  escala?: number;
  fondo?: string;
}

/** Captura un nodo visible u oculto (fuera de pantalla) y devuelve un PNG. */
export async function capturarNodoPng(
  nodo: HTMLElement,
  opciones: OpcionesCaptura = {},
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("El recibo solo se puede generar en el navegador.");
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      /* seguimos con la fuente de reserva */
    }
  }

  await Promise.all(
    Array.from(nodo.querySelectorAll("img")).map((img) =>
      img.complete
        ? img.decode().catch(() => undefined)
        : new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          }),
    ),
  );

  const ancho = Math.max(nodo.scrollWidth, 1);
  const alto = Math.max(nodo.scrollHeight, 1);
  const html2canvas = await cargarHtml2Canvas();

  const canvas = await html2canvas(nodo, {
    scale: opciones.escala ?? 2,
    useCORS: true,
    allowTaint: true,
    logging: false,
    backgroundColor: opciones.fondo ?? "#fbf8f2",
    imageTimeout: 15000,
    width: ancho,
    height: alto,
    windowWidth: ancho,
    windowHeight: alto,
  });

  if (!canvas || canvas.width < 2 || canvas.height < 2) {
    throw new Error("El recibo se generó vacío.");
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((resultado) => resolve(resultado), "image/png");
  });

  if (!blob) throw new Error("No pudimos convertir el recibo a imagen.");
  return blob;
}

/** Descarga un Blob como archivo. */
export function descargarBlob(blob: Blob, nombre: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Normaliza un teléfono a formato wa.me (solo dígitos, sin 0 inicial). */
function telefonoWhatsapp(telefono: string | null | undefined): string {
  let digitos = (telefono ?? "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.startsWith("54")) return digitos;
  digitos = digitos.replace(/^0+/, "");
  if (digitos.startsWith("15") && digitos.length > 10) {
    digitos = digitos.slice(2);
  }
  return `549${digitos}`;
}

export type ResultadoCompartirImagen =
  | "compartido"
  | "whatsapp"
  | "descargado"
  | "cancelado";

/**
 * Comparte una imagen por WhatsApp.
 *
 * `telefono` es el destinatario (dueño del negocio). Si no hay, abre WhatsApp
 * sin destinatario. En cualquier caso deja la imagen descargada si el share
 * nativo no está disponible.
 */
export async function compartirImagenWhatsApp(params: {
  blob: Blob;
  telefono?: string | null;
  texto: string;
  nombreArchivo: string;
}): Promise<ResultadoCompartirImagen> {
  const { blob, telefono, texto, nombreArchivo } = params;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    const archivo = new File([blob], nombreArchivo, { type: "image/png" });
    let puedeCompartir = false;
    try {
      puedeCompartir =
        typeof navigator.canShare === "function"
          ? navigator.canShare({ files: [archivo] })
          : false;
    } catch {
      puedeCompartir = false;
    }

    if (puedeCompartir) {
      try {
        await navigator.share({ title: "Recibo de pago", text: texto, files: [archivo] });
        return "compartido";
      } catch (fallo) {
        if (fallo instanceof DOMException && fallo.name === "AbortError") {
          return "cancelado";
        }
        // Otro error: seguimos con el fallback.
      }
    }
  }

  // Fallback: descargamos la imagen y abrimos WhatsApp con el texto.
  descargarBlob(blob, nombreArchivo);
  const numero = telefonoWhatsapp(telefono);
  const url = numero
    ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
    : `https://wa.me/?text=${encodeURIComponent(texto)}`;
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
  return "whatsapp";
}
