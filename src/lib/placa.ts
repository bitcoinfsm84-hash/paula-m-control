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
  /** WhatsApp de la vendedora o del negocio, según el origen. */
  whatsapp?: string | null;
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

/**
 * Layout de la placa (función pura): reserva el pie y calcula si el contenido
 * entra. En Feed la foto es más baja y el detalle va en 1 línea para que las
 * cuotas no pisen el pie ni se salgan del lienzo (B1b).
 */
export interface LayoutPlaca {
  ancho: number;
  alto: number;
  margen: number;
  xFoto: number;
  yFoto: number;
  /** La foto es siempre cuadrada: `anchoFoto === altoFoto`. */
  anchoFoto: number;
  altoFoto: number;
  yTexto: number;
  fuenteNombre: number;
  lineaNombre: number;
  fuentePrecio: number;
  avancePrecio: number;
  fuenteDetalle: number;
  lineaDetalle: number;
  maxLineasDetalle: number;
  yPie: number;
  yMaxContenido: number;
  cabe: boolean;
}

export function layoutPlaca(formato: FormatoPlaca): LayoutPlaca {
  const { ancho, alto } = dimensionesPlaca(formato);
  const esHistoria = formato === "historia";
  const margen = 80;
  const anchoUtil = ancho - margen * 2;
  const yFoto = 190;
  // 1:1 en ambos formatos: Historias usa todo el ancho útil (920) y Feed una
  // foto más chica (460) para que el título, precio, cuotas y pie entren.
  const anchoFoto = esHistoria ? anchoUtil : 460;
  const altoFoto = anchoFoto;
  const xFoto = margen + (anchoUtil - anchoFoto) / 2;
  const yTexto = yFoto + altoFoto + (esHistoria ? 60 : 50);
  const fuenteNombre = esHistoria ? 62 : 54;
  const lineaNombre = esHistoria ? 72 : 60;
  const fuentePrecio = esHistoria ? 58 : 50;
  const avancePrecio = esHistoria ? 74 : 60;
  const fuenteDetalle = esHistoria ? 34 : 30;
  const lineaDetalle = esHistoria ? 42 : 34;
  const maxLineasDetalle = esHistoria ? 2 : 1;
  const yPie = alto - margen - 60;
  const yMaxContenido =
    yTexto +
    lineaNombre * 2 +
    8 +
    avancePrecio +
    lineaDetalle * maxLineasDetalle;

  return {
    ancho,
    alto,
    margen,
    xFoto,
    yFoto,
    anchoFoto,
    altoFoto,
    yTexto,
    fuenteNombre,
    lineaNombre,
    fuentePrecio,
    avancePrecio,
    fuenteDetalle,
    lineaDetalle,
    maxLineasDetalle,
    yPie,
    yMaxContenido,
    cabe: yMaxContenido <= yPie - 16,
  };
}

function dibujarPlaca(
  datos: DatosPlaca,
  formato: FormatoPlaca,
  imagen: HTMLImageElement | null,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const layout = layoutPlaca(formato);
  const { ancho, alto, margen } = layout;
  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = COLORES.papel;
  ctx.fillRect(0, 0, ancho, alto);

  const anchoUtil = ancho - margen * 2;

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

  // Foto 1:1 (o monograma de respaldo)
  const { xFoto, yFoto, anchoFoto, altoFoto } = layout;
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(xFoto, yFoto, anchoFoto, altoFoto, 36);
  } else {
    ctx.rect(xFoto, yFoto, anchoFoto, altoFoto);
  }
  ctx.clip();
  ctx.fillStyle = "#efe9dd";
  ctx.fillRect(xFoto, yFoto, anchoFoto, altoFoto);
  if (imagen) {
    const escala = Math.max(anchoFoto / imagen.width, altoFoto / imagen.height);
    const w = imagen.width * escala;
    const h = imagen.height * escala;
    ctx.drawImage(
      imagen,
      xFoto + (anchoFoto - w) / 2,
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
      xFoto + anchoFoto / 2,
      yFoto + altoFoto / 2,
    );
    ctx.textAlign = "left";
  }
  ctx.restore();

  // Texto
  let y = layout.yTexto;
  ctx.textBaseline = "top";
  ctx.fillStyle = COLORES.tinta;
  ctx.font = `700 ${layout.fuenteNombre}px Georgia, serif`;

  const lineas = envolverTexto(
    datos.nombre,
    anchoUtil,
    (texto) => ctx.measureText(texto).width,
    2,
  );
  for (const linea of lineas) {
    ctx.fillText(linea, margen, y);
    y += layout.lineaNombre;
  }

  y += 8;
  ctx.fillStyle = COLORES.acento;
  ctx.font = `700 ${layout.fuentePrecio}px Arial, sans-serif`;
  ctx.fillText(String(datos.precio ?? ""), margen, y);
  y += layout.avancePrecio;

  if (datos.detalle) {
    ctx.fillStyle = COLORES.tinta2;
    ctx.font = `500 ${layout.fuenteDetalle}px Arial, sans-serif`;
    const lineasDetalle = envolverTexto(
      datos.detalle,
      anchoUtil,
      (texto) => ctx.measureText(texto).width,
      layout.maxLineasDetalle,
    );
    for (const linea of lineasDetalle) {
      ctx.fillText(linea, margen, y);
      y += layout.lineaDetalle;
    }
  }

  // Pie (siempre reservado por el layout)
  const yPie = layout.yPie;
  const pie = textoPiePlaca(datos);
  ctx.fillStyle = COLORES.tinta;
  ctx.font = "600 34px Arial, sans-serif";
  ctx.fillText(pie.principal.slice(0, 54), margen, yPie);
  if (pie.secundaria) {
    ctx.fillStyle = COLORES.tinta2;
    ctx.font = "500 28px Arial, sans-serif";
    ctx.fillText(pie.secundaria.slice(0, 52), margen, yPie + 44);
  }

  return canvas;
}

/** Normaliza un teléfono para el pie: `+5491155555555` (o `null`). */
export function normalizarWhatsappPlaca(valor: unknown): string | null {
  const crudo = String(valor ?? "").trim();
  if (!crudo) return null;
  const digitos = crudo.replace(/\D/g, "");
  if (digitos.length < 8 || digitos.length > 15) return null;
  return `+${digitos}`;
}

export interface TextoPiePlaca {
  principal: string;
  secundaria: string | null;
}

/**
 * Texto del pie según el origen: número de la revendedora o del negocio, y
 * fallback limpio a "Consultá por WhatsApp" si no hay número cargado.
 */
export function textoPiePlaca(
  datos: Pick<DatosPlaca, "whatsapp" | "vendedor" | "cta">,
): TextoPiePlaca {
  const numero = normalizarWhatsappPlaca(datos.whatsapp);
  const cta = String(datos.cta ?? "").trim();
  const principal = numero
    ? `WhatsApp: ${numero}`
    : cta || "Consultá por WhatsApp";
  const vendedor = String(datos.vendedor ?? "").trim();
  return {
    principal,
    secundaria: vendedor ? `Recomendado por ${vendedor}` : null,
  };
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
