"use client";

import { comprimirFoto } from "@/lib/imagen";
import { MAX_IMAGEN_BYTES, validarArchivoImagen } from "@/lib/imagenes";
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

const BUCKET = "productos";
const MAX_BYTES = MAX_IMAGEN_BYTES;

export interface ResultadoSubidaImagen {
  ok: boolean;
  url?: string;
  /** `true` si se guardó como data URL porque no hay Supabase configurado. */
  local?: boolean;
  error?: string;
}

export interface OpcionesSubidaImagen {
  /** Ancho máximo de compresión (default 1080). */
  maxAncho?: number;
  /** Calidad WebP/JPEG (default 0.76). */
  calidad?: number;
  /** Prefijo del archivo, por ejemplo `landing`. */
  prefijo?: string;
  /**
   * Formato de salida. `auto` usa WebP cuando el navegador lo soporta.
   * Para OG/WhatsApp conviene forzar `jpeg`.
   */
  formato?: "auto" | "jpeg" | "webp";
}

function dataUrlABlob(dataUrl: string): Blob {
  const [cabecera, base64] = dataUrl.split(",");
  const mime = /data:([^;]+)/.exec(cabecera ?? "")?.[1] ?? "image/jpeg";
  const binario = atob(base64 ?? "");
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Sube la foto de un producto al bucket público `productos`.
 *
 * Convención de path: `<negocio_id>/<timestamp>-<aleatorio>.webp` (o `.jpg`
 * si el navegador no soporta WebP). Las políticas de Storage validan esa
 * primera carpeta contra la membresía del usuario.
 * La imagen se comprime antes de subir para no mandar 8 MB desde el celular.
 *
 * Si la app corre sin Supabase configurado (modo local), devuelve la data URL
 * comprimida para no bloquear el formulario; en producción siempre sube.
 */
export async function subirImagenProducto(
  archivo: File,
  negocioId: string | null | undefined,
  opciones: OpcionesSubidaImagen = {},
): Promise<ResultadoSubidaImagen> {
  const validacion = await validarArchivoImagen(archivo);
  if (!validacion.ok) {
    return {
      ok: false,
      error: validacion.error ?? "Elegí una imagen JPG, PNG o WebP válida.",
    };
  }

  if (archivo.size > MAX_BYTES) {
    return { ok: false, error: "La foto es muy grande: usá una imagen de hasta 5 MB." };
  }

  let dataUrl: string;
  try {
    // 1080 px de ancho, WebP 0.76 con fallback a JPEG. El navegador respeta
    // la orientación EXIF en `comprimirFoto`.
    dataUrl = await comprimirFoto(
      archivo,
      opciones.maxAncho ?? 1080,
      opciones.calidad ?? 0.76,
      opciones.formato ?? "auto",
    );
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "No pudimos procesar la foto.",
    };
  }

  if (!isSupabaseConfigured()) {
    return { ok: true, url: dataUrl, local: true };
  }

  const cliente = getSupabaseClient();
  if (!cliente) {
    return { ok: false, error: "Supabase no está configurado." };
  }
  if (!negocioId) {
    return { ok: false, error: "No encontramos el negocio para guardar la foto." };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(negocioId)) {
    return { ok: false, error: "El identificador del negocio no es válido." };
  }

  const prefijo = String(opciones.prefijo ?? "")
    .trim()
    .replace(/[^a-z0-9-]/gi, "")
    .slice(0, 24);
  const path = `${negocioId}/${prefijo ? `${prefijo}-` : ""}${Date.now()}-${crypto.randomUUID()}.${
    dataUrl.startsWith("data:image/webp") ? "webp" : "jpg"
  }`;
  const blob = dataUrlABlob(dataUrl);

  const { error } = await cliente.storage.from(BUCKET).upload(path, blob, {
    contentType: blob.type || "image/jpeg",
    upsert: false,
    cacheControl: "31536000",
  });

  if (error) {
    return {
      ok: false,
      error:
        "No pudimos subir la foto al almacenamiento. Revisá el bucket `productos` y las políticas de Storage.",
    };
  }

  const { data } = cliente.storage.from(BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) {
    return { ok: false, error: "La foto subió pero no pudimos obtener su URL." };
  }

  return { ok: true, url: data.publicUrl };
}

export { BUCKET as BUCKET_PRODUCTOS };

/**
 * Borra una foto anterior SOLO si pertenece al negocio actual.
 *
 * Las URLs importadas de otro negocio se dejan intactas: nunca se borra el
 * archivo original de otra tienda. Si la URL es data: o no es del bucket
 * `productos`, no se hace nada.
 */
export async function eliminarImagenProductoAnterior(
  url: string | null | undefined,
  negocioId: string | null | undefined,
): Promise<void> {
  if (!url || !negocioId || !isSupabaseConfigured()) return;

  let path: string | null = null;
  try {
    const parsed = new URL(url);
    const marcador = "/storage/v1/object/public/productos/";
    if (!parsed.pathname.includes(marcador)) return;
    const crudo = parsed.pathname.split(marcador)[1] ?? "";
    path = decodeURIComponent(crudo);
  } catch {
    return;
  }

  if (!path || !path.startsWith(`${negocioId}/`)) return;

  const cliente = getSupabaseClient();
  if (!cliente) return;
  await cliente.storage.from(BUCKET).remove([path]).catch(() => undefined);
}
