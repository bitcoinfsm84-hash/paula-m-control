/**
 * Generación de placas para Historias / Feed (F2).
 *
 * - 1080×1920 (historia) o 1080×1080 (feed), un formato por vez.
 * - Si la imagen falla o el canvas queda "tainted" por CORS, se regenera sin
 *   foto (monograma) para que la descarga/compartir nunca falle (P4).
 * - Las piezas puras (dimensiones, corte de texto) se testean con node --test.
 */

export type FormatoPlaca = "historia" | "feed";

import type { MotivoOcasion } from "./calendarioEstacional.ts";
import { MARCA_AGUA } from "./marcaAgua.ts";

export interface DatosPlaca {
  tipo: "producto" | "combo";
  /** Nombre del producto o combo. */
  nombre: string;
  /** Precio ya formateado (contado o "desde $X"). */
  precio: string;
  /** Detalle corto: cuotas, "−10%", cantidad de productos, etc. */
  detalle?: string | null;
  /** Productos incluidos (combo): se dibujan en lugar del detalle. */
  items?: string[] | null;
  /** Imagen principal (URL http(s) o data URL). */
  imagenUrl?: string | null;
  /** Nombre del negocio. */
  negocio: string;
  /** Vendedora, si el link trae `?ref=`. */
  vendedor?: string | null;
  /** WhatsApp de la vendedora o del negocio, según el origen. */
  whatsapp?: string | null;
  /** Logo del negocio (opcional; si falta, se dibuja el monograma). */
  logoUrl?: string | null;
  /** Texto de cierre. */
  cta?: string | null;
  /** Fase 74: insignia de la ocasión activa, sólo si el producto aplica. */
  ocasion?: { etiqueta: string; motivo: MotivoOcasion } | null;
}

export const FIRMA_PLACA = MARCA_AGUA;

export function textoFirmaPlaca(): string {
  return FIRMA_PLACA;
}

/** Texto visible de la insignia en la placa; `null` si no hay ocasión. */
export function textoInsigniaPlaca(
  datos: Pick<DatosPlaca, "ocasion">,
): string | null {
  const etiqueta = String(datos.ocasion?.etiqueta ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 32);
  return etiqueta || null;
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

/** Lista compacta de productos para la placa de un combo. */
export function resumenItemsPlaca(
  items: readonly string[] | null | undefined,
  limite = 6,
): string {
  const limpios = (items ?? [])
    .map((item) => String(item ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const tope = Number.isFinite(limite) && limite > 0 ? Math.trunc(limite) : 6;
  const visibles = limpios.slice(0, tope);
  const resto = Math.max(0, limpios.length - visibles.length);
  return `${visibles.join(" · ")}${resto > 0 ? ` · +${resto} más` : ""}`;
}

/** Nombre de archivo seguro para la placa. */export function nombreArchivoPlaca(nombre: string, formato: FormatoPlaca): string {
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

export interface LogoPlaca {
  url: string | null;
  iniciales: string;
}

/**
 * Resuelve el logo circular: URL válida o respaldo con iniciales.
 * (Función pura, testeable sin canvas.)
 */
export function resolverLogoPlaca(
  negocio: string | null | undefined,
  logoUrl: unknown,
): LogoPlaca {
  const inicialesTexto = iniciales(String(negocio ?? "")) || "PM";
  const url = String(logoUrl ?? "").trim();
  const valida = /^(https?:\/\/|data:image\/|\/(?!\/))/i.test(url);
  return {
    url: valida ? url : null,
    iniciales: inicialesTexto,
  };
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
  /** Arriba del logo y del nombre de la tienda. */
  yMarca: number;
  ySubtitulo: number;
  diametroLogo: number;
  xTextoMarca: number;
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
  const yMarca = esHistoria ? 72 : 54;
  const ySubtitulo = esHistoria ? 126 : 100;
  const diametroLogo = esHistoria ? 64 : 56;
  const xTextoMarca = margen + diametroLogo + 16;
  const yFoto = esHistoria ? 190 : 150;
  // 1:1 en ambos formatos. En Feed la foto se agrandó a 520 y el encabezado
  // se compactó para que título, precio, cuotas y pie sigan entrando.
  const anchoFoto = esHistoria ? anchoUtil : 520;
  const altoFoto = anchoFoto;
  const xFoto = margen + (anchoUtil - anchoFoto) / 2;
  const yTexto = yFoto + altoFoto + (esHistoria ? 60 : 44);
  const fuenteNombre = esHistoria ? 62 : 50;
  const lineaNombre = esHistoria ? 72 : 54;
  const fuentePrecio = esHistoria ? 58 : 50;
  const avancePrecio = esHistoria ? 74 : 52;
  const fuenteDetalle = esHistoria ? 34 : 28;
  const lineaDetalle = esHistoria ? 42 : 30;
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
    yMarca,
    ySubtitulo,
    diametroLogo,
    xTextoMarca,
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

function dibujarMotivoPlaca(
  ctx: CanvasRenderingContext2D,
  motivo: MotivoOcasion,
  x: number,
  y: number,
  tamano: number,
): void {
  const ROJO = "#b54a42";
  const VERDE = "#2f6b4f";
  const ORO = "#e3b956";
  const CREMA = "#fff8e8";
  ctx.save();

  if (motivo === "madre") {
    ctx.fillStyle = ROJO;
    ctx.beginPath();
    ctx.moveTo(x + tamano / 2, y + tamano);
    ctx.bezierCurveTo(
      x - 3,
      y + tamano * 0.55,
      x + 2,
      y - 1,
      x + tamano / 2,
      y + tamano * 0.25,
    );
    ctx.bezierCurveTo(
      x + tamano - 2,
      y - 1,
      x + tamano + 3,
      y + tamano * 0.55,
      x + tamano / 2,
      y + tamano,
    );
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = ORO;
    ctx.beginPath();
    ctx.arc(x + tamano * 0.72, y + tamano * 0.24, tamano * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else if (motivo === "padre") {
    ctx.fillStyle = VERDE;
    ctx.beginPath();
    ctx.arc(x + tamano / 2, y + tamano / 2, tamano / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ORO;
    ctx.lineWidth = Math.max(2, tamano * 0.13);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + tamano * 0.24, y + tamano * 0.82);
    ctx.lineTo(x + tamano * 0.72, y + tamano * 0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + tamano * 0.76, y + tamano * 0.24, tamano * 0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = ROJO;
    ctx.beginPath();
    ctx.arc(x + tamano * 0.74, y + tamano * 0.74, tamano * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (motivo === "nino") {
    ctx.fillStyle = ROJO;
    ctx.beginPath();
    ctx.moveTo(x + tamano / 2, y);
    ctx.lineTo(x + tamano, y + tamano * 0.78);
    ctx.lineTo(x, y + tamano * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = ORO;
    ctx.beginPath();
    ctx.moveTo(x + tamano / 2, y + tamano * 0.12);
    ctx.lineTo(x + tamano * 0.7, y + tamano * 0.55);
    ctx.lineTo(x + tamano * 0.3, y + tamano * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = VERDE;
    ctx.fillRect(x, y + tamano * 0.78, tamano, tamano * 0.16);
    ctx.fillStyle = ORO;
    ctx.beginPath();
    ctx.arc(x + tamano / 2, y, tamano * 0.09, 0, Math.PI * 2);
    ctx.fill();
  } else if (motivo === "generico") {
    ctx.fillStyle = ORO;
    ctx.beginPath();
    for (let punto = 0; punto < 10; punto += 1) {
      const radio = punto % 2 === 0 ? tamano / 2 : tamano / 5;
      const angulo = -Math.PI / 2 + (punto * Math.PI) / 5;
      const px = x + tamano / 2 + Math.cos(angulo) * radio;
      const py = y + tamano / 2 + Math.sin(angulo) * radio;
      if (punto === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = CREMA;
    ctx.beginPath();
    ctx.arc(x + tamano / 2, y + tamano / 2, tamano * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Navidad / Reyes: cajita con moño, colores cálidos y ribete dorado.
    ctx.fillStyle = ROJO;
    ctx.fillRect(x + 1, y + tamano * 0.4, tamano - 2, tamano * 0.58);
    ctx.fillStyle = "#8f3530";
    ctx.fillRect(x, y + tamano * 0.3, tamano, tamano * 0.2);
    ctx.fillStyle = ORO;
    ctx.fillRect(x + tamano * 0.44, y + tamano * 0.28, tamano * 0.12, tamano * 0.7);
    ctx.strokeStyle = VERDE;
    ctx.lineWidth = Math.max(2, tamano * 0.1);
    ctx.beginPath();
    ctx.arc(x + tamano * 0.37, y + tamano * 0.2, tamano * 0.18, 0, Math.PI * 2);
    ctx.arc(x + tamano * 0.63, y + tamano * 0.2, tamano * 0.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = ORO;
    ctx.beginPath();
    ctx.arc(x + tamano * 0.5, y + tamano * 0.2, tamano * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = CREMA;
    ctx.beginPath();
    ctx.arc(x + tamano * 0.2, y + tamano * 0.12, tamano * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
function dibujarInsigniaPlaca(
  ctx: CanvasRenderingContext2D,
  datos: DatosPlaca,
  layout: LayoutPlaca,
): void {
  const etiqueta = textoInsigniaPlaca(datos);
  if (!etiqueta || !datos.ocasion) return;

  const alto = 42;
  const icono = 20;
  const padding = 12;
  const separacion = 8;
  ctx.save();
  ctx.font = "700 22px Arial, sans-serif";
  const anchoTexto = ctx.measureText(etiqueta).width;
  const ancho = padding * 2 + icono + separacion + anchoTexto;
  const x = layout.ancho - layout.margen - ancho;
  const y = layout.ySubtitulo - 4;

  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, ancho, alto, alto / 2);
  } else {
    ctx.rect(x, y, ancho, alto);
  }
  ctx.fillStyle = "#fff8e8";
  ctx.fill();
  ctx.strokeStyle = "#d7c39a";
  ctx.lineWidth = 2;
  ctx.stroke();

  dibujarMotivoPlaca(
    ctx,
    datos.ocasion.motivo,
    x + padding,
    y + (alto - icono) / 2,
    icono,
  );

  ctx.fillStyle = COLORES.acento;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(etiqueta, x + padding + icono + separacion, y + alto / 2);
  ctx.restore();
}

function dibujarFirmaPlaca(
  ctx: CanvasRenderingContext2D,
  layout: LayoutPlaca,
): void {
  ctx.save();
  ctx.fillStyle = COLORES.tinta2;
  ctx.font = "500 20px Arial, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillText(
    FIRMA_PLACA,
    layout.ancho - layout.margen,
    layout.alto - 18,
  );
  ctx.restore();
}

function dibujarPlaca(
  datos: DatosPlaca,
  formato: FormatoPlaca,
  imagen: HTMLImageElement | null,
  logo: HTMLImageElement | null,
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

  // Marca: logo circular + nombre de la tienda.
  const marca = resolverLogoPlaca(datos.negocio, datos.logoUrl);
  const diametro = layout.diametroLogo;
  const centroX = margen + diametro / 2;
  const centroY = layout.yMarca + diametro / 2 - 6;

  ctx.save();
  ctx.beginPath();
  ctx.arc(centroX, centroY, diametro / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#efe9dd";
  ctx.fillRect(centroX - diametro / 2, centroY - diametro / 2, diametro, diametro);
  if (logo) {
    const escala = Math.max(diametro / logo.width, diametro / logo.height);
    const anchoLogo = logo.width * escala;
    const altoLogo = logo.height * escala;
    ctx.drawImage(
      logo,
      centroX - anchoLogo / 2,
      centroY - altoLogo / 2,
      anchoLogo,
      altoLogo,
    );
  } else {
    ctx.fillStyle = COLORES.tinta2;
    ctx.font = `600 ${Math.round(diametro * 0.42)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(marca.iniciales, centroX, centroY + 1);
    ctx.textAlign = "left";
  }
  ctx.restore();

  // Borde suave del círculo.
  ctx.strokeStyle = COLORES.linea;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centroX, centroY, diametro / 2 - 1, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = COLORES.tinta;
  ctx.font = "600 40px Georgia, serif";
  ctx.textBaseline = "top";
  ctx.fillText(
    String(datos.negocio ?? "").slice(0, 28),
    layout.xTextoMarca,
    layout.yMarca,
  );

  ctx.fillStyle = COLORES.tinta2;
  ctx.font = "500 26px Arial, sans-serif";
  ctx.fillText(
    datos.tipo === "combo" ? "COMBO DEL CATÁLOGO" : "DEL CATÁLOGO",
    layout.xTextoMarca,
    layout.ySubtitulo,
  );

  dibujarInsigniaPlaca(ctx, datos, layout);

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

  if (datos.detalle || datos.items?.length) {
    ctx.fillStyle = COLORES.tinta2;
    ctx.font = `500 ${layout.fuenteDetalle}px Arial, sans-serif`;
    const detalle = datos.items?.length
      ? `Incluye ${resumenItemsPlaca(datos.items)}`
      : String(datos.detalle ?? "");
    const lineasDetalle = envolverTexto(
      detalle,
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

  dibujarFirmaPlaca(ctx, layout);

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

  const marca = resolverLogoPlaca(datos.negocio, datos.logoUrl);
  const [imagen, logo] = await Promise.all([
    datos.imagenUrl ? cargarImagen(datos.imagenUrl) : Promise.resolve(null),
    marca.url ? cargarImagen(marca.url) : Promise.resolve(null),
  ]);

  // Cualquier fallo de dibujo (CORS, API de canvas) cae al respaldo sin foto.
  // Si el logo es el que "tinta" el canvas, se reintenta sin logo.
  try {
    const conTodo = dibujarPlaca(datos, formato, imagen, logo);
    if (conTodo) {
      const blob = await canvasABlob(conTodo);
      if (blob) return blob;
    }
  } catch {
    /* seguimos con el respaldo */
  }

  try {
    const sinLogo = dibujarPlaca(datos, formato, imagen, null);
    if (sinLogo) {
      const blob = await canvasABlob(sinLogo);
      if (blob) return blob;
    }
  } catch {
    /* seguimos con el respaldo */
  }

  try {
    const sinFoto = dibujarPlaca(datos, formato, null, null);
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
