/**
 * Geometría pura del recorte de portada.
 *
 * Los offsets devueltos están normalizados por el ancho/alto del lienzo
 * (0 = centrado, 1 = un lienzo completo). Así el mismo valor sirve para la
 * vista previa y para el canvas de exportación.
 */
export interface DimensionesPortada {
  naturalWidth: number;
  naturalHeight: number;
}

export function limitesPortada(
  imagen: DimensionesPortada,
  ancho: number,
  alto: number,
  zoom: number,
  rotacion: number,
): { x: number; y: number } {
  const grados = ((rotacion % 360) + 360) % 360;
  const rotada = grados === 90 || grados === 270;
  const anchoBase = rotada ? imagen.naturalHeight : imagen.naturalWidth;
  const altoBase = rotada ? imagen.naturalWidth : imagen.naturalHeight;
  const escala = Math.max(ancho / anchoBase, alto / altoBase) * zoom;

  return {
    x: Math.max(0, (anchoBase * escala - ancho) / (2 * ancho)),
    y: Math.max(0, (altoBase * escala - alto) / (2 * alto)),
  };
}
