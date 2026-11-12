import { formatDateTime, formatMoney, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobante de pago en imagen — estilo POS/terminal de pago.
 *
 * Diseño compacto (600x800px), optimizado para móvil y WhatsApp.
 * Dibujado a mano sobre canvas (sin librerías, 100% offline) a 3x para máxima nitidez.
 * Estética tipo POS/terminal de pago: limpio, compacto, profesional.
 */

export interface ReciboData {
  nombreNegocio?: string;
  clienteNombre: string;
  clienteTelefono?: string | null;
  numeroCuota: number;
  totalCuotas: number;
  montoPagado: number;
  fechaPago: string | Date;
  metodoPago: string;
  /** Saldo real de la venta/cuota después de este pago. */
  saldoRestante: number;
  comprobanteId: string;
  producto?: string;
  totalVenta?: number;
  saldoVentaTotal?: number;
  notas?: string;
}

/* Colores — paleta POS moderna */
const FONDO = "#FFFFFF";
const SUPERFICIE = "#F8FAFC";
const TINTA = "#0F172A";
const TINTA_2 = "#334155";
const TINTA_3 = "#64748B";
const LINEA = "#E2E8F0";
const ACENTO = "#059669";      // Verde esmeralda POS
const ACENTO_SUAVE = "#ECFDF5";
const ACENTO_FUERTE = "#047857";
const PELIGRO = "#DC2626";
const ACENTO_CLARO = "#D1FAE5";

const ANCHO = 600;
const ALTO = 800;
const MARGEN = 40;
const DERECHA = ANCHO - 40;
const ESCALA = 3; // 3x para máxima nitidez en WhatsApp

/** Familia real que next/font cargó, con fallback local. */
function familia(variable: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const valor = getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim()
    .replace(/^["']|["']$/g, "");
  return valor ? `"${valor}", ${fallback}` : fallback;
}

/** Ajusta el tamaño de fuente hasta que el texto entre en el ancho dado. */
function ajustarTexto(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxAncho: number,
  tamano: number,
  estilo: string,
  familiaBase: string,
): void {
  let actual = tamano;
  ctx.font = `${estilo} ${actual}px ${familiaBase}`;
  while (ctx.measureText(texto).width > maxAncho && actual > 9) {
    actual -= 1;
    ctx.font = `${estilo} ${actual}px ${familiaBase}`;
  }
}

/** Recorta con puntos suspensivos si no entra ni al tamaño mínimo. */
function recortar(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxAncho: number,
): string {
  if (ctx.measureText(texto).width <= maxAncho) return texto;
  let recortado = texto;
  while (recortado.length > 1 && ctx.measureText(`${recortado}…`).width > maxAncho) {
    recortado = recortado.slice(0, -1);
  }
  return `${recortado.trim()}…`;
}

/** Parte un texto en líneas que entren en el ancho disponible. */
function envolver(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxAncho: number,
): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of palabras) {
    const candidato = actual ? `${actual} ${palabra}` : palabra;
    if (ctx.measureText(candidato).width > maxAncho && actual) {
      lineas.push(actual);
      actual = palabra;
    } else {
      actual = candidato;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

function rectRedondeado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Texto auxiliar en micro-mayúsculas con tracking amplio (como `.eyebrow`). */
function eyebrow(
  ctx: CanvasRenderingContext2D,
  texto: string,
  x: number,
  y: number,
  { align = "left" as CanvasTextAlign, color = "#64748B", tamano = 10 } = {},
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.font = `600 ${tamano}px ${familia("--font-sans", "system-ui, sans-serif")}`;
  const espaciado = tamano * 0.18;
  const ancho = ctx.measureText(texto).width + espaciado * Math.max(texto.length - 1, 0);
  let inicio = x;
  if (align === "right") inicio = x - ancho;
  if (align === "center") inicio = x - ancho / 2;
  for (const letra of texto) {
    ctx.fillText(letra, inicio, y);
    inicio += ctx.measureText(letra).width + espaciado;
  }
  ctx.restore();
}

/** Sello de goma con rotación de −1.5°, la firma visual de la app. */
function sello(
  ctx: CanvasRenderingContext2D,
  texto: string,
  xCentro: number,
  yCentro: number,
): void {
  ctx.save();
  ctx.translate(xCentro, yCentro);
  ctx.rotate((-1.5 * Math.PI) / 180);
  ctx.font = `700 10px ${familia("--font-sans", "system-ui, sans-serif")}`;
  const anchoTexto = ctx.measureText(texto).width + texto.length * 1.4;
  const ancho = anchoTexto + 26;
  const alto = 28;
  rectRedondeado(ctx, -ancho / 2, -alto / 2, ancho, alto, 5);
  ctx.fillStyle = "#ECFDF5";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#059669";
  ctx.stroke();
  eyebrow(ctx, texto, 0, 3.5, { align: "center", color: "#059669", tamano: 10 });
  ctx.restore();
}

function divisorPunteado(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.save();
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 8]);
  ctx.beginPath();
  ctx.moveTo(40, y);
  ctx.lineTo(560, y);
  ctx.stroke();
  ctx.restore();
}

function hairline(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.save();
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(40, y);
  ctx.lineTo(560, y);
  ctx.stroke();
  ctx.restore();
}

function fechaISO(fecha: string | Date): string {
  return fecha instanceof Date ? fecha.toISOString() : fecha;
}

/**
 * Genera la imagen PNG del recibo de pago (100% offline).
 * Estilo POS/Banco: limpio, tabla de filas, monto protagonista, sin emojis.
 */
export async function generarImagenRecibo(data: ReciboData): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("El comprobante solo se puede generar en el navegador.");
  }

  // Esperamos las fuentes para que el comprobante no salga con la letra de reserva.
  if (document.fonts) {
    try {
      await document.fonts.ready;
    } catch {
      /* si falla, seguimos con el fallback tipográfico */
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = 600 * 3;  // 1800px a 3x
  canvas.height = 720 * 3; // 2160px a 3x (altura recortada)

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No pudimos preparar el comprobante.");
  ctx.scale(3, 3);
  ctx.textBaseline = "alphabetic";

  // Constantes de layout
  const ANCHO = 600;
  const ALTO = 720;
  const MARGEN = 32;
  const ANCHO_INTERNO = ANCHO - MARGEN * 2; // 536px
  const CENTRO = ANCHO / 2;
  const DERECHA = ANCHO - MARGEN; // 568
  
  // Colores
  const NEGRO = "#0F172A";
  const GRIS = "#64748B";
  const GRIS_CLARO = "#94A3B8";
  const LINEA = "#E2E8F0";
  const VERDE = "#059669";
  const VERDE_FONDO = "#ECFDF5";
  const ROJO = "#DC2626";

  // Fondo blanco
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, ANCHO, ALTO);

  // Tarjeta con borde redondeado
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.roundRect(16, 16, ANCHO - 32, ALTO - 32, 12);
  ctx.fill();
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.strokeRect(16, 16, ANCHO - 32, ALTO - 32);

  let y = 44;

  // ==================== HEADER ====================
  // Nombre del negocio centrado, negrita, sin emoji
  ctx.fillStyle = NEGRO;
  ctx.textAlign = "center";
  ctx.font = `700 20px "system-ui, -apple-system, sans-serif"`;
  ctx.fillText(data.nombreNegocio?.trim() || "Paula M control", CENTRO, y);
  y += 10;

  // Sello único "PAGO REGISTRADO" arriba a la derecha
  const selloTexto = "PAGO REGISTRADO";
  ctx.save();
  ctx.translate(ANCHO - 56, y + 8);
  ctx.rotate((-1.5 * Math.PI) / 180);
  ctx.font = "700 9px system-ui, -apple-system, sans-serif";
  const sAncho = ctx.measureText(selloTexto).width + selloTexto.length * 1.2;
  const sAnchoTotal = sAncho + 16;
  const sAlto = 22;
  ctx.beginPath();
  ctx.roundRect(-sAnchoTotal / 2, -sAlto / 2, sAnchoTotal, sAlto, 4);
  ctx.fillStyle = VERDE_FONDO;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = VERDE;
  ctx.stroke();
  ctx.fillStyle = VERDE;
  ctx.font = "700 8px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(selloTexto, 0, 3);
  ctx.restore();

  y += 26;

  // Línea divisoria
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 20;

  // ==================== MONTO PRINCIPAL ====================
  // Etiqueta "MONTO ABONADO" en pequeño
  ctx.fillStyle = GRIS;
  ctx.textAlign = "center";
  ctx.font = `600 10px "system-ui, -apple-system, sans-serif"`;
  ctx.fillText("MONTO ABONADO", CENTRO, y);
  y += 16;

  // Monto principal grande
  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  const montoTexto = formatMoney(monto);
  ctx.fillStyle = NEGRO;
  ctx.font = `700 48px "Georgia, serif"`;
  ctx.fillText(montoTexto, CENTRO, y);
  y += 52;

  // Cuota info (si aplica)
  if (data.totalCuotas > 0) {
    ctx.fillStyle = GRIS;
    ctx.font = `500 12px "system-ui, -apple-system, sans-serif"`;
    ctx.fillText(
      `Cuota ${data.numeroCuota} de ${data.totalCuotas}`,
      CENTRO, y
    );
    y += 18;
  }

  // Línea divisoria
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 16;

  // ==================== FILAS DE DETALLES (TABLA) ====================
  const labelX = MARGEN;
  const valorX = ANCHO - MARGEN;

  const dibujarFila = (label: string, valor: string) => {
    // Label a la izquierda
    ctx.fillStyle = GRIS;
    ctx.textAlign = "left";
    ctx.font = `500 12px "system-ui, -apple-system, sans-serif"`;
    ctx.fillText(label.toUpperCase(), labelX, y + 16);
    
    // Valor a la derecha
    ctx.fillStyle = NEGRO;
    ctx.textAlign = "right";
    ctx.font = `500 14px "Georgia, serif"`;
    ctx.fillText(valor, valorX, y + 16);
    y += 32;
  };

  // Fila 1: CLIENTE
  dibujarFila("Cliente", data.clienteNombre);

  // Fila 2: PRODUCTO
  if (data.producto?.trim()) {
    dibujarFila("Producto", data.producto.trim());
  }

  // Fila 3: FECHA
  dibujarFila("Fecha", formatDateTime(fechaISO(data.fechaPago)));

  // Fila 4: MÉTODO DE PAGO
  dibujarFila("Método", data.metodoPago.toUpperCase());

  // Fila 5: COMPROBANTE N°
  dibujarFila("Comprobante", data.comprobanteId.slice(0, 12).toUpperCase());

  y += 10;

  // Línea divisoria
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 16;

  // ==================== SALDO PENDIENTE ====================
  const saldoRestante = Number.isFinite(data.saldoRestante) ? data.saldoRestante : 0;
  const hayDeudaTotal = data.saldoVentaTotal !== undefined;
  let deudaTotal = 0;
  if (hayDeudaTotal) {
    deudaTotal = Math.max(0, Number(data.saldoVentaTotal) || 0);
  }

  // Determinar qué mostrar
  let textoSaldo = "";
  let colorSaldo = NEGRO;
  
  if (hayDeudaTotal) {
    if (deudaTotal <= 0.01) {
      textoSaldo = "SIN DEUDA PENDIENTE";
      colorSaldo = VERDE;
    } else {
      textoSaldo = `SALDO PENDIENTE: ${formatMoney(deudaTotal)}`;
      colorSaldo = ROJO;
    }
  } else {
    if (saldoRestante > 0.01) {
      textoSaldo = `SALDO PENDIENTE: ${formatMoney(saldoRestante)}`;
      colorSaldo = ROJO;
    } else {
      textoSaldo = "CUOTA SALDADA";
      colorSaldo = VERDE;
    }
  }

  // Etiqueta "SALDO PENDIENTE" arriba
  ctx.fillStyle = GRIS;
  ctx.textAlign = "center";
  ctx.font = `600 9px "system-ui, -apple-system, sans-serif"`;
  ctx.fillText("ESTADO DE DEUDA", CENTRO, y);
  y += 14;

  // Valor grande
  ctx.fillStyle = colorSaldo;
  ctx.font = `600 20px "Georgia, serif"`;
  ctx.fillText(textoSaldo, CENTRO, y);
  y += 30;

  // Línea divisoria final
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 14;

  // ==================== PIE ====================
  ctx.fillStyle = GRIS;
  ctx.textAlign = "center";
  ctx.font = `500 11px "system-ui, -apple-system, sans-serif"`;
  ctx.fillText("Gracias por tu pago", CENTRO, y);
  y += 18;

  ctx.fillStyle = GRIS_CLARO;
  ctx.font = `400 9px "system-ui, -apple-system, sans-serif"`;
  ctx.fillText(
    `Comprobante ${data.comprobanteId.slice(0, 12).toUpperCase()} · ${formatDateTime(fechaISO(data.fechaPago))}`,
    CENTRO, y
  );
  y += 14;

  ctx.fillStyle = GRIS_CLARO;
  ctx.font = `400 9px "system-ui, -apple-system, sans-serif"`;
  ctx.fillText("Emitido con Paula M control", CENTRO, y);

  // Generar blob
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((resultado) => resolve(resultado), "image/png");
  });

  if (!blob) throw new Error("No pudimos generar la imagen del comprobante.");
  return blob;
}

/** Texto del comprobante para pegar o compartir sin imagen. */
export function mensajeReciboTexto(data: ReciboData): string {
  // Mensaje corto y amigable para compartir por WhatsApp
  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  const nombre = data.clienteNombre || "cliente";
  
  return `¡Hola ${nombre}! Aquí tienes tu comprobante de pago de ${formatMoney(data.montoPagado)}. ¡Gracias por tu pago! - Paula M control`;
}

/** Descarga el comprobante como PNG con nombre fechado. */
export async function descargarRecibo(
  blob: Blob,
  comprobanteId: string,
): Promise<void> {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `recibo_${comprobanteId.slice(0, 8)}_${todayISO()}.png`;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(url);
}

export type ResultadoCompartir = "compartido" | "whatsapp" | "cancelado";

/**
 * Comparte el comprobante: primero intenta el share nativo con la imagen
 * (Android/iOS) y, si no está disponible, cae a WhatsApp con texto corto.
 */
export async function compartirReciboWhatsApp(
  data: ReciboData,
  blobImage?: Blob,
): Promise<"compartido" | "whatsapp" | "cancelado"> {
  const mensaje = mensajeReciboTexto(data);
  const telefono = whatsappPhone(data.clienteTelefono);

  if (blobImage && typeof navigator !== "undefined" && navigator.canShare) {
    const archivo = new File(
      [blobImage],
      `recibo_${data.comprobanteId.slice(0, 8)}.png`,
      { type: "image/png" },
    );

    let puedeCompartirArchivo = false;
    try {
      puedeCompartirArchivo = navigator.canShare({ files: [archivo] });
    } catch {
      puedeCompartirArchivo = false;
    }

    if (puedeCompartirArchivo) {
      try {
        await navigator.share({
          title: "Comprobante de pago",
          text: `¡Hola ${data.clienteNombre}! Aquí tienes tu comprobante de pago de ${formatMoney(data.montoPagado)}. ¡Gracias por tu pago! - Paula M control`,
          files: [archivo],
        });
        return "compartido";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return "cancelado";
        }
        // Cualquier otro fallo cae al envío por WhatsApp.
      }
    }
  }

  // Fallback a WhatsApp con mensaje corto
  const url = telefono
    ? `https://wa.me/${telefono}?text=${encodeURIComponent(
        `¡Hola ${data.clienteNombre}! Aquí tienes tu comprobante de pago de ${formatMoney(data.montoPagado)}. ¡Gracias por tu pago! - Paula M control`
      )}`
    : `https://wa.me/?text=${encodeURIComponent(
        `¡Hola! Aquí tienes tu comprobante de pago de ${formatMoney(data.montoPagado)}. ¡Gracias por tu pago! - Paula M control`
      )}`;

  window.open(url, "_blank", "noopener,noreferrer");
  return "whatsapp";
}