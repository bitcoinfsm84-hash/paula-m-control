"use client";

import {
  eliminarImagenProductoAnterior,
  subirImagenProducto,
  type ResultadoSubidaImagen,
} from "./storageProductos";

/**
 * Sube la portada/logo de la landing al mismo bucket público `productos`.
 *
 * Path: `<negocio_id>/landing-<timestamp>-<uuid>.(webp|jpg)`. Las políticas de
 * Storage ya validan la carpeta del negocio, así que no hace falta un bucket
 * nuevo. Guardar una URL en la fila evita el Egress de un data URL en cada
 * visita pública.
 *
 * En modo local (sin Supabase) devuelve un data URL para no bloquear la vista
 * previa; en producción siempre devuelve la URL pública.
 */
export async function subirImagenLanding(
  archivo: File,
  negocioId: string | null | undefined,
): Promise<ResultadoSubidaImagen> {
  return subirImagenProducto(archivo, negocioId, {
    maxAncho: 1600,
    calidad: 0.82,
    prefijo: "landing",
  });
}

/** Borra la portada anterior solo si pertenece al bucket y al negocio. */
export async function eliminarImagenLandingAnterior(
  url: string | null | undefined,
  negocioId: string | null | undefined,
): Promise<void> {
  await eliminarImagenProductoAnterior(url, negocioId);
}
