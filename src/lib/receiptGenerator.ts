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
  canvas.height = 800 * 3; // 2400px a 3x

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No pudimos preparar el comprobante.");
  ctx.scale(3, 3);
  ctx.textBaseline = "alphabetic";

  // Fondo blanco
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, 600, 800);
  
  // Tarjeta blanca con borde redondeado
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.roundRect(24, 24, 552, 752, 16);
  ctx.fill();
  
  // Borde sutil
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 1;
  ctx.strokeRect(24, 24, 552, 752);

  let y = 52;

  // Header: Logo/Icono + Nombre del negocio
  const negocio = data.nombreNegocio?.trim() || "Paula M control";
  ctx.fillStyle = "#0F172A";
  ctx.textAlign = "center";
  ctx.font = `600 22px "system-ui, -apple-system, sans-serif"`;
  ctx.fillText("💳", 300, 80);
  ctx.font = `600 20px "system-ui, -apple-system, sans-serif"`;
  ctx.fillText(data.nombreNegocio?.trim() || "Paula M control", 300, 120);

  // Línea divisoria
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(60, 145);
  ctx.lineTo(540, 145);
  ctx.stroke();

  // Hero: Estado - PAGO REGISTRADO
  ctx.fillStyle = "#059669";
  ctx.font = "600 14px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("✓ PAGO REGISTRADO", 300, 185);

  // Héroe: monto abonado
  ctx.fillStyle = "#0F172A";
  ctx.font = "400 11px system-ui, -apple-system, sans-serif";
  ctx.fillText("MONTO ABONADO", 300, 210);
  
  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  ctx.fillStyle = "#0F172A";
  ctx.font = "700 52px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(formatMoney(monto), 300, 270);

  // Cuota info
  if (data.totalCuotas > 0) {
    ctx.fillStyle = "#64748B";
    ctx.font = "500 14px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `Cuota ${data.numeroCuota} de ${data.totalCuotas}`,
      300,
      320
    );
  }

  // Sello verde "PAGO REGISTRADO" en la esquina superior derecha de la zona de monto
  ctx.save();
  ctx.translate(480, 160);
  ctx.rotate((-1.5 * Math.PI) / 180);
  ctx.font = "700 10px system-ui, -apple-system, sans-serif";
  const anchoTexto = ctx.measureText("PAGO REGISTRADO").width + "PAGO REGISTRADO".length * 1.4;
  const ancho = anchoTexto + 24;
  const alto = 26;
  ctx.beginPath();
  ctx.roundRect(-ancho / 2, -13, ancho, 26, 6);
  ctx.fillStyle = "#ECFDF5";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#059669";
  ctx.stroke();
  ctx.fillStyle = "#059669";
  ctx.font = "700 9px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("PAGO REGISTRADO", 0, 4);
  ctx.restore();

  // Línea divisoria
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(60, 240);
  ctx.lineTo(540, 240);
  ctx.stroke();

  // Detalles en grid compacto
  let yPos = 180;
  const anchoDisponible = 440;
  const labelX = 60;
  const valorX = 540;

  const fila = (label: string, valor: string, { destacada = false } = {}) => {
    ctx.fillStyle = "#64748B";
    ctx.font = "500 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(label.toUpperCase(), 60, yPos);
    
    const tamano = destacada ? 20 : 15;
    ctx.textAlign = "right";
    ctx.fillStyle = "#0F172A";
    ctx.font = destacada ? "600 17px Georgia, serif" : "600 15px Georgia, serif";
    ctx.fillText(valor, 540, yPos + (destacada ? 22 : 18));
    yPos += destacada ? 42 : 34;
  };

  // Detalles
  fila("Cliente", data.clienteNombre);
  if (data.producto?.trim()) fila("Producto", data.producto.trim());
  if (data.totalVenta && data.totalVenta > 0) fila("Total del crédito", formatMoney(data.totalVenta));
  fila("Fecha", formatDateTime(fechaISO(data.fechaPago)));
  fila("Método", data.metodoPago.toUpperCase());
  fila("Comprobante", data.comprobanteId.slice(0, 12).toUpperCase());

  const saldo = Number.isFinite(data.saldoRestante) ? data.saldoRestante : 0;
  const hayDeudaTotal = data.saldoVentaTotal !== undefined;
  const deudaTotal = hayDeudaTotal ? Math.max(0, Number(data.saldoVentaTotal) || 0) : 0;
  const creditoSaldado = hayDeudaTotal && deudaTotal <= 0.01;

  if (!hayDeudaTotal) {
    const texto = data.saldoRestante > 0.01 ? formatMoney(data.saldoRestante) : "Cuota saldada";
    ctx.fillStyle = data.saldoRestante > 0.01 ? "#DC2626" : "#059669";
    ctx.font = "600 16px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(texto, 300, 380);
  }

  if (data.saldoVentaTotal !== undefined) {
    const deudaTotal = Math.max(0, Number(data.saldoVentaTotal) || 0);
    const creditoSaldado = deudaTotal <= 0.01;
    const texto = creditoSaldado ? "Sin deuda pendiente" : formatMoney(deudaTotal);
    ctx.fillStyle = creditoSaldado ? "#059669" : "#DC2626";
    ctx.font = "600 16px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(texto, 300, 430);
  }

  if (data.notas?.trim()) {
    ctx.fillStyle = "#64748B";
    ctx.font = "400 13px system-ui, -apple-system, sans-serif";
    const lineas = envolver(ctx, data.notas.trim(), 440).slice(0, 2);
    ctx.textAlign = "center";
    let yNotas = 480;
    for (const linea of lineas) {
      ctx.fillText(linea, 300, yNotas);
      yNotas += 18;
    }
  }

  // Pie
  ctx.fillStyle = "#64748B";
  ctx.font = "400 11px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Gracias por tu pago", 300, 680);
  
  ctx.fillStyle = "#64748B";
  ctx.font = "400 10px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Comprobante ${data.comprobanteId.slice(0, 12).toUpperCase()} · ${formatDateTime(fechaISO(data.fechaPago))}`,
    300,
    720
  );

  ctx.fillStyle = "#94A3B8";
  ctx.font = "400 10px system-ui, -apple-system, sans-serif";
  ctx.fillText("Emitido con Paula M control", 300, 760);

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