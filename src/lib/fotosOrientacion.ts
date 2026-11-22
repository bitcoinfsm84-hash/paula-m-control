/** Aviso compartido por el alta y la cámara de la tarjeta. */
export const AVISO_FOTO_VERTICAL =
  "Usá fotos verticales (3:4 o 4:5). Las cuadradas u horizontales se recortan en el catálogo y conviene reemplazarlas.";

export interface DimensionesFoto {
  ancho: number;
  alto: number;
}

/** La foto es vertical sólo si el alto supera el ancho. */
export function esFotoVertical(ancho: number, alto: number): boolean {
  return Number.isFinite(ancho) && Number.isFinite(alto) && alto > ancho;
}

export function mensajeFotoNoVertical(
  ancho: number,
  alto: number,
): string | null {
  return esFotoVertical(ancho, alto) ? null : AVISO_FOTO_VERTICAL;
}

/** Lee dimensiones en el navegador sin bloquear el flujo si el archivo falla. */
export async function medirFoto(
  archivo: File,
): Promise<DimensionesFoto | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(archivo);
      const medidas = { ancho: bitmap.width, alto: bitmap.height };
      bitmap.close?.();
      return medidas;
    } catch {
      // Fallback con <img> para formatos que createImageBitmap no decodifica.
    }
  }

  if (typeof document === "undefined") return null;

  return new Promise((resolver) => {
    const url = URL.createObjectURL(archivo);
    const imagen = new Image();
    imagen.onload = () => {
      resolver({ ancho: imagen.naturalWidth, alto: imagen.naturalHeight });
      URL.revokeObjectURL(url);
    };
    imagen.onerror = () => {
      resolver(null);
      URL.revokeObjectURL(url);
    };
    imagen.src = url;
  });
}
