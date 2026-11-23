/**
 * Compresión de fotos para productos y perfil.
 *
 * - Redimensiona por ancho (máximo recibido) y limita la altura para no subir
 *   fotos gigantes.
 * - Exporta WebP calidad 0.76 cuando el navegador lo soporta; si no, cae a
 *   JPEG con el mismo tamaño.
 * - `createImageBitmap(..., { imageOrientation: "from-image" })` respeta la
 *   orientación EXIF de las fotos de cámara.
 */
export type FormatoImagenSalida = "auto" | "webp" | "jpeg";

let soporteWebp: boolean | null = null;

function soportaWebp(): boolean {
  if (soporteWebp !== null) return soporteWebp;
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    soporteWebp = canvas.toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    soporteWebp = false;
  }
  return soporteWebp;
}

export async function comprimirFoto(
  archivo: File,
  maximo = 360,
  calidad = 0.82,
  formato: FormatoImagenSalida = "auto",
): Promise<string> {
  if (typeof document === "undefined") {
    throw new Error("La foto solo se puede procesar en el navegador.");
  }

  const bitmap = await cargarBitmap(archivo);
  // `maximo` es el ancho máximo. También evitamos alturas excesivas.
  const escala = Math.min(
    1,
    Math.max(1, maximo) / Math.max(1, bitmap.width),
    1400 / Math.max(1, bitmap.height),
  );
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

  const usarWebp = formato !== "jpeg" && soportaWebp();
  const tipo = usarWebp ? "image/webp" : "image/jpeg";
  const dataUrl = canvas.toDataURL(tipo, calidad);

  // Fallback limpio: si el navegador no produjo WebP, guardamos JPEG.
  if (usarWebp && !dataUrl.startsWith("data:image/webp")) {
    return canvas.toDataURL("image/jpeg", calidad);
  }
  return dataUrl;
}

async function cargarBitmap(
  archivo: File,
): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(archivo, {
        imageOrientation: "from-image",
      });
    } catch {
      // Navegadores viejos no aceptan las opciones o no soportan el formato.
      return createImageBitmap(archivo);
    }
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
