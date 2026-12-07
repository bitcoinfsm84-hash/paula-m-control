"use client";

import {
  subirImagenProducto,
  type ResultadoSubidaImagen,
} from "@/lib/storageProductos";

const PREFIJO_LOGO = "logo";

function dataUrlABlob(dataUrl: string): { blob: Blob; extension: string } {
  const [cabecera, base64] = dataUrl.split(",");
  const mime = /data:([^;]+)/.exec(cabecera ?? "")?.[1] ?? "image/jpeg";
  const binario = atob(base64 ?? "");
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i);
  }
  return {
    blob: new Blob([bytes], { type: mime }),
    extension: mime === "image/png" ? "png" : "jpg",
  };
}

/**
 * Sube el logo del negocio al bucket público `productos` (el mismo que ya usa
 * el catálogo) con un prefijo `logo-`.
 *
 * Se guarda una URL HTTPS en `negocios.logo_url`, nunca un `data:image/...`:
 * WhatsApp/Open Graph no puede leer data URLs en `og:image`.
 */
export async function subirLogoNegocio(
  archivo: File,
  negocioId: string | null | undefined,
): Promise<ResultadoSubidaImagen> {
  const resultado = await subirImagenProducto(archivo, negocioId, {
    maxAncho: 1200,
    calidad: 0.84,
    prefijo: PREFIJO_LOGO,
    formato: "jpeg",
  });

  if (resultado.ok && resultado.local) {
    return {
      ok: false,
      error:
        "El logo necesita Supabase Storage para tener una URL pública. Configurá Supabase y volvé a intentarlo.",
    };
  }

  return resultado;
}

/** Convierte un logo viejo guardado como data URL y lo sube a Storage. */
export async function subirLogoNegocioDesdeDataUrl(
  dataUrl: string,
  negocioId: string | null | undefined,
): Promise<ResultadoSubidaImagen> {
  const valor = String(dataUrl ?? "").trim();
  if (!/^data:image\//i.test(valor)) {
    return { ok: false, error: "El logo no es una imagen válida." };
  }

  try {
    const { blob, extension } = dataUrlABlob(valor);
    const archivo = new File([blob], `logo.${extension}`, {
      type: blob.type || "image/jpeg",
    });
    return subirLogoNegocio(archivo, negocioId);
  } catch {
    return { ok: false, error: "No pudimos procesar el logo para subirlo." };
  }
}

/** ¿Es una URL que se puede usar tal cual en `og:image`? */
export function esLogoPublico(valor: string | null | undefined): boolean {
  const url = String(valor ?? "").trim();
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export { PREFIJO_LOGO };
