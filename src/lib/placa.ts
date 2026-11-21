/**
 * Generación de placas para Historias / Feed (F2).
 *
 * - 1080×1920 (historia) o 1080×1080 (feed), un formato por vez.
 * - Si la imagen falla o el canvas queda "tainted" por CORS, se regenera sin
 *   foto (monograma) para que la descarga/compartir nunca falle (P4).
 * - Las piezas puras (dimensiones, corte de texto) se testean con node --test.
 */

export type FormatoPlaca = "historia" | "feed";

export interface DatosPlaca {
  tipo: "producto" | "combo";
  /** Nombre del producto o combo. */
  nombre: string;
  /** Precio ya formateado (contado o "desde $X"). */
  precio: string;
  /** Detalle corto: cuotas, "−10%", cantidad de productos, etc. */
  detalle?: string | null;
  /** Imagen principal (URL http(s) o data URL). */
  imagenUrl?: string | null;
  /** Nombre del negocio. */
  negocio: string;
  /** Vendedora, si el link trae `?ref=`. */
  vendedor?: string | null;
  /** Texto de cierre. */
  cta?: string | null;
}

export const DIMENSIONES_PLACA: Record<FormatoPlaca, { ancho: number; alto: number }> = {
  historia: { ancho: 1080, alto: 1920 },
  feed: { ancho: 1080, alto: 1080 },
};

export function dimensionesPlaca(formato: FormatoPlaca): { ancho: number; alto: number } {
  return DIMENSIONES_PLACA[formato] ?? DIMENSIONES_PLACA.historia;
}

/** Corte de texto por ancho, con una función de medición inyectable. */
export function envolverTexto(
  texto: string,
  maxAncho: number,
  medir: (texto: string) => number,
  maxLineas = 3,
): string[] {
  const limpio = String(texto ?? "").replace(/\s+/g, " ").trim();
  if (!limpio || maxAncho <= 0) return [];

  const palabras = limpio.split(" ");
  const lineas: string[] = [];
  let actual = "";

  for (const palabra of palabras) {
    const candidato = actual ? `${actual} ${palabra}` : palabra;
    if (medir(candidato) <= maxAncho || !actual) {
      actual = candidato;
      continue;
    }
    lineas.push(actual);
    actual = palabra;
    if (lineas.length >= maxLineas) break;
  }

  if (actual && lineas.length < maxLineas) lineas.push(actual);

  // Si sobran palabras, la última línea termina en "…".
  const textoReconstruido = lineas.join(" ");
  if (textoReconstruido.length < limpio.length) {
    const ultima = lineas[lineas.length - 1] ?? "";
    lineas[lineas.length - 1] = `${ultima.slice(0, Math.max(0, ultima.length - 1))}…`;
  }

  return lineas.slice(0, maxLineas);
}

/** Nombre de archivo seguro para la placa. */
export function nombreArchivoPlaca(nombre: string, formato: FormatoPlaca): string {
  const base = String(nombre ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "catalogo";
  return `placa-${base}-${formato}.png`;
}

/* -------------------------------------------------------------------------- */
/* Dibujo (solo navegador)                                                    */
/* -------------------------------------------------------------------------- */

const COLORES = {
  papel: "#f7f4ed",
  tinta: "#2b2622",
  tinta2: "#6f675e",
  linea: "#ded5c6",
  acento: "#7b5940",
  blanco: "#ffffff",
};

function cargarImagen(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolver) => {
    if (typeof window === "undefined" || !url) {
      resolver(null);
      return;
    }
    const imagen = new window.Image();
    imagen.crossOrigin = "anonymous";
    imagen.decoding = "async";
    const timeout = window.setTimeout(() => resolver(null), 5000);
    imagen.onload = () => {
      window.clearTimeout(timeout);
      resolver(imagen);
    };
    imagen.onerror = () => {
      window.clearTimeout(timeout);
      resolver(null);
    };
    imagen.src = url;
  });
}

function iniciales(nombre: string): string {
  return String(nombre ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? "")
    .join("");
}

function dibujarPlaca(
  datos: DatosPlaca,
  formato: FormatoPlaca,
  imagen: HTMLImageElement | null,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const { ancho, alto } = dimensionesPlaca(formato);
  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = COLORES.papel;
  ctx.fillRect(0, 0, ancho, alto);

  const margen = 80;
  const anchoUtil = ancho - margen * 2;
  const esHistoria = formato === "historia";

  // Marca
  ctx.fillStyle = COLORES.tinta;
  ctx.font = "600 40px Georgia, serif";
  ctx.textBaseline = "top";
  ctx.fillText(String(datos.negocio ?? "").slice(0, 34), margen, 72);

  ctx.fillStyle = COLORES.tinta2;
  ctx.font = "500 26px Arial, sans-serif";
  ctx.fillText(
    datos.tipo === "combo" ? "COMBO DEL CATÁLOGO" : "DEL CATÁLOGO",
    margen,
    126,
  );

  // Foto (o monograma de respaldo)
  const altoFoto = esHistoria ? 980 : 560;
  const yFoto = 190;
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(margen, yFoto, anchoUtil, altoFoto, 36);
  } else {
    ctx.rect(margen, yFoto, anchoUtil, altoFoto);
  }
  ctx.clip();
  ctx.fillStyle = "#efe9dd";
  ctx.fillRect(margen, yFoto, anchoUtil, altoFoto);
  if (imagen) {
    const escala = Math.max(anchoUtil / imagen.width, altoFoto / imagen.height);
    const w = imagen.width * escala;
    const h = imagen.height * escala;
    ctx.drawImage(
      imagen,
      margen + (anchoUtil - w) / 2,
      yFoto + (altoFoto - h) / 2,
      w,
      h,
    );
  } else {
    ctx.fillStyle = COLORES.tinta2;
    ctx.font = "600 180px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      iniciales(datos.nombre) || "PM",
      margen + anchoUtil / 2,
      yFoto + altoFoto / 2,
    );
    ctx.textAlign = "left";
  }
  ctx.restore();

  // Texto
  let y = yFoto + altoFoto + 60;
  ctx.textBaseline = "top";
  ctx.fillStyle = COLORES.tinta;
  ctx.font = "700 62px Georgia, serif";

  const lineas = envolverTexto(
    datos.nombre,
    anchoUtil,
    (texto) => ctx.measureText(texto).width,
    2,
  );
  for (const linea of lineas) {
    ctx.fillText(linea, margen, y);
    y += 72;
  }

  y += 8;
  ctx.fillStyle = COLORES.acento;
  ctx.font = "700 58px Arial, sans-serif";
  ctx.fillText(String(datos.precio ?? ""), margen, y);
  y += 74;

  if (datos.detalle) {
    ctx.fillStyle = COLORES.tinta2;
    ctx.font = "500 34px Arial, sans-serif";
    const lineasDetalle = envolverTexto(
      datos.detalle,
      anchoUtil,
      (texto) => ctx.measureText(texto).width,
      2,
    );
    for (const linea of lineasDetalle) {
      ctx.fillText(linea, margen, y);
      y += 42;
    }
  }

  // Pie
  const yPie = alto - margen - 60;
  ctx.fillStyle = COLORES.tinta;
  ctx.font = "600 34px Arial, sans-serif";
  ctx.fillText(String(datos.cta ?? "Consultá por WhatsApp"), margen, yPie);
  if (datos.vendedor) {
    ctx.fillStyle = COLORES.tinta2;
    ctx.font = "500 28px Arial, sans-serif";
    ctx.fillText(`Recomendado por ${datos.vendedor}`.slice(0, 52), margen, yPie + 44);
  }

  return canvas;
}

function canvasABlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolver) => {
    try {
      canvas.toBlob((blob) => resolver(blob), "image/png", 0.95);
    } catch {
      resolver(null);
    }
  });
}

/**
 * Genera la placa y devuelve el PNG (o `null` si no se pudo).
 *
 * Si la foto hace fallar el canvas (CORS), reintenta sin foto.
 */
export async function generarPlacaBlob(
  datos: DatosPlaca,
  formato: FormatoPlaca,
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;

  const imagen = datos.imagenUrl ? await cargarImagen(datos.imagenUrl) : null;

  // Cualquier fallo de dibujo (CORS, API de canvas) cae al respaldo sin foto.
  try {
    const conFoto = dibujarPlaca(datos, formato, imagen);
    if (conFoto) {
      const blob = await canvasABlob(conFoto);
      if (blob) return blob;
    }
  } catch {
    /* seguimos con el respaldo */
  }

  try {
    const sinFoto = dibujarPlaca(datos, formato, null);
    if (!sinFoto) return null;
    return await canvasABlob(sinFoto);
  } catch {
    return null;
  }
}

/** Descarga la placa como archivo. */
export function descargarPlaca(blob: Blob, nombre: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
