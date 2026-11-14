/**
 * Compresión de fotos para el perfil.
 *
 * Guardamos la imagen como data URL JPEG dentro de la configuración local
 * (IndexedDB). Achicarla evita llenar el almacenamiento y mantiene liviano el
 * comprobante que genera html2canvas.
 */
export async function comprimirFoto(
  archivo: File,
  maximo = 360,
  calidad = 0.82,
): Promise<string> {
  if (typeof document === "undefined") {
    throw new Error("La foto solo se puede procesar en el navegador.");
  }

  const bitmap = await cargarBitmap(archivo);
  const escala = Math.min(1, maximo / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.max(1, Math.round(bitmap.width * escala));
  const alto = Math.max(1, Math.round(bitmap.height * escala));

  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No pudimos procesar la foto.");
  // Fondo blanco: evita que un PNG con transparencia salga negro en JPEG.
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, ancho, alto);
  ctx.drawImage(bitmap, 0, 0, ancho, alto);

  return canvas.toDataURL("image/jpeg", calidad);
}

function cargarBitmap(archivo: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(archivo);
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No pudimos leer la imagen."));
    };
    img.src = url;
  });
}
