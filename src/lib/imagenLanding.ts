/**
 * Compresión liviana de la portada de la landing, en el navegador.
 *
 * Se guarda como data URL JPEG dentro de `negocios.landing_portada_url` (texto).
 * La imagen se reduce a 1600×1000 como máximo y se baja la calidad hasta quedar
 * debajo del límite, para no inflar la fila ni la respuesta de PostgREST.
 *
 * Este módulo usa APIs del navegador; solo debe importarse desde componentes
 * cliente (`/mi-pagina`).
 */

export interface OpcionesImagenPortada {
  maxAncho?: number;
  maxAlto?: number;
  calidad?: number;
  /** Tamaño máximo del data URL final (caracteres). */
  maxBytes?: number;
}

export const PORTADA_MAX_BYTES = 850_000;
export const PORTADA_MAX_ARCHIVO = 12_000_000;

function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const imagen = new Image();
    imagen.onload = () => resolve(imagen);
    imagen.onerror = () =>
      reject(new Error("No pudimos leer la imagen. Probá con otro archivo."));
    imagen.src = url;
  });
}

/**
 * Devuelve un data URL `image/jpeg` comprimido, listo para guardar.
 * Lanza un `Error` con mensaje humano si el archivo no sirve.
 */
export async function comprimirImagenPortada(
  archivo: File,
  opciones: OpcionesImagenPortada = {},
): Promise<string> {
  if (!archivo.type.startsWith("image/")) {
    throw new Error("Elegí una imagen (JPG, PNG o WebP).");
  }
  if (archivo.size > PORTADA_MAX_ARCHIVO) {
    throw new Error("La imagen es muy pesada. Usá una de menos de 12 MB.");
  }

  const maxAncho = opciones.maxAncho ?? 1_400;
  const maxAlto = opciones.maxAlto ?? 900;
  const maxBytes = opciones.maxBytes ?? PORTADA_MAX_BYTES;

  const objectUrl = URL.createObjectURL(archivo);
  try {
    const imagen = await cargarImagen(objectUrl);
    const anchoOriginal = imagen.naturalWidth || imagen.width;
    const altoOriginal = imagen.naturalHeight || imagen.height;
    if (!anchoOriginal || !altoOriginal) {
      throw new Error("La imagen no tiene dimensiones válidas.");
    }

    const escala = Math.min(
      1,
      maxAncho / anchoOriginal,
      maxAlto / altoOriginal,
    );
    const ancho = Math.max(1, Math.round(anchoOriginal * escala));
    const alto = Math.max(1, Math.round(altoOriginal * escala));

    const canvas = document.createElement("canvas");
    canvas.width = ancho;
    canvas.height = alto;
    const contexto = canvas.getContext("2d");
    if (!contexto) throw new Error("No pudimos procesar la imagen.");
    // Fondo blanco: si el original tiene transparencia, el JPEG no queda negro.
    contexto.fillStyle = "#ffffff";
    contexto.fillRect(0, 0, ancho, alto);
    contexto.drawImage(imagen, 0, 0, ancho, alto);

    let calidad = Math.min(0.9, Math.max(0.4, opciones.calidad ?? 0.82));
    let dataUrl = canvas.toDataURL("image/jpeg", calidad);
    while (dataUrl.length > maxBytes && calidad > 0.42) {
      calidad = Math.round((calidad - 0.08) * 100) / 100;
      dataUrl = canvas.toDataURL("image/jpeg", calidad);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Tamaño aproximado del data URL en KB, para mostrar en la UI. */
export function tamanoImagenKb(dataUrl: string): number {
  return Math.max(0, Math.round((dataUrl.length * 0.75) / 1024));
}
