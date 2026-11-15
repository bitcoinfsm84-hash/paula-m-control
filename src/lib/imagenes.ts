/**
 * Validación de imágenes por contenido real (magic bytes), no por extensión.
 *
 * Formatos aceptados: JPEG, PNG y WebP. El límite de 5 MB se aplica en el
 * cliente antes de comprimir y en el proxy de imágenes antes de responder.
 */

export const MAX_IMAGEN_BYTES = 5 * 1024 * 1024;

export type TipoImagen = "image/jpeg" | "image/png" | "image/webp";

export interface ValidacionImagen {
  ok: boolean;
  tipo?: TipoImagen;
  error?: string;
}

function coincide(bytes: Uint8Array, firma: number[], inicio = 0): boolean {
  if (bytes.length < inicio + firma.length) return false;
  return firma.every((valor, indice) => bytes[inicio + indice] === valor);
}

/** Detecta el tipo real a partir de los primeros bytes. */
export function detectarTipoImagen(bytes: Uint8Array): TipoImagen | null {
  if (coincide(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";

  if (
    coincide(bytes, [
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ])
  ) {
    return "image/png";
  }

  if (
    coincide(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    coincide(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }

  return null;
}

export function validarTamanoImagen(tamano: number): ValidacionImagen {
  if (!Number.isFinite(tamano) || tamano <= 0) {
    return { ok: false, error: "El archivo está vacío." };
  }
  if (tamano > MAX_IMAGEN_BYTES) {
    return {
      ok: false,
      error: "La imagen supera el máximo de 5 MB.",
    };
  }
  return { ok: true };
}

/** Lee los primeros 12 bytes de un File/Blob y valida que sea una imagen real. */
export async function validarArchivoImagen(
  archivo: Blob,
): Promise<ValidacionImagen> {
  const tamano = validarTamanoImagen(archivo.size);
  if (!tamano.ok) return tamano;

  if (!archivo.type.startsWith("image/")) {
    return { ok: false, error: "Elegí una imagen JPG, PNG o WebP." };
  }

  try {
    const cabecera = new Uint8Array(
      await archivo.slice(0, 12).arrayBuffer(),
    );
    const tipo = detectarTipoImagen(cabecera);
    if (!tipo) {
      return {
        ok: false,
        error: "El archivo no es una imagen JPG, PNG o WebP válida.",
      };
    }
    return { ok: true, tipo };
  } catch {
    return { ok: false, error: "No pudimos leer la imagen." };
  }
}
