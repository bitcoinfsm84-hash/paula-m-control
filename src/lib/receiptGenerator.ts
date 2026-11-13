import { formatDateTime, formatMoney, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobante de pago/venta estilo ticket térmico POS.
 * 
 * Estética de ticket de impresora:
 * - Ancho compacto: 600px
 * - Padding mínimo: 30px laterales, 12px verticales
 * - Sin esquinas redondeadas (rectangular)
 * - Líneas punteadas para separar secciones
 * - Fuente monoespaciada para datos
 * - Altura compacta: ~400px máximo
 * - Sin emojis ni elementos no funcionales
 */

export interface ReciboData {
  nombreNegocio?: string;
  clienteNombre: string;
  clienteTelefono?: string | null;
  numeroCuota?: number;
  totalCuotas?: number;
  montoPagado: number;
  fechaPago: string | Date;
  metodoPago: string;
  saldoRestante?: number;
  comprobanteId: string;
  producto?: string;
  totalVenta?: number;
  saldoVentaTotal?: number;
  notas?: string;
}

/* Colores POS térmico */
const FONDO = "#FFFFFF";
const TINTA = "#000000";
const TINTA_2 = "#666666";
const LINEA = "#E0E0E0";
const ACENTO = "#059669";
const ACENTO_SUAVE = "#ECFDF5";

const ANCHO = 600;
const MARGEN = 30;
const ESCALA = 3; // 3x para máxima nitidez en WhatsApp

/** Familia monoespaciada para ticket de impresora */
const FAMILIA_MONO = "Courier New, Lucida Console, monospace";

/** Parte un texto en líneas que entren en el ancho disponible. */
function envolver(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxAncho: number,
): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  ctx.font = `400 12px ${FAMILIA_MONO}`;
  for (const palabra of palabras) {
    const candidato = actual ? `${actual}  ${palabra}` : palabra;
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

function fechaISO(fecha: string | Date): string {
  return fecha instanceof Date ? fecha.toISOString() : fecha;
}

/**
 * Mide el alto necesario para renderizar todo el contenido (compacto).
 */
function calcularAlto(
  ctx: CanvasRenderingContext2D,
  data: ReciboData,
): number {
  let alto = MARGEN * 2; // Superior

  // Header: nombre del negocio
  ctx.font = `700 18px ${FAMILIA_MONO}`;
  alto += 30;

  // Línea divisoria
  alto += 12;

  // Monto abonado
  ctx.font = `400 12px ${FAMILIA_MONO}`;
  alto += 18;
  ctx.font = `700 36px ${FAMILIA_MONO}`;
  alto += 50;

  // Información adicional
  ctx.font = `500 12px ${FAMILIA_MONO}`;
  alto += 20;

  // Sello
  alto += 20;

  // Línea divisoria
  alto += 12;

  // Detalles en grid
  ctx.font = `500 11px ${FAMILIA_MONO}`;
  if (data.clienteNombre) alto += 16; // Cliente
  if (data.producto?.trim()) alto += 16; // Producto
  if (data.totalVenta && data.totalVenta > 0) alto += 16; // Total
  alto += 14; // Fecha
  alto += 14; // Método
  alto += 14; // Comprobante

  // Saldo restante
  const haySaldoVentaTotal = data.saldoVentaTotal !== undefined;
  ctx.font = `600 14px ${FAMILIA_MONO}`;
  alto += 24;

  // Notas (si hay)
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN);
    alto += lineas.length * 16 + 12;
  }

  // Pie
  ctx.font = `400 10px ${FAMILIA_MONO}`;
  alto += 16;
  ctx.font = `400 9px ${FAMILIA_MONO}`;
  alto += 12;

  return alto + MARGEN * 2;
}

/**
 * Genera la imagen PNG del recibo estilo ticket térmico (100% offline).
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

  const familiaBase = FAMILIA_MONO;

  // Crear canvas con altura calculada
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No pudimos preparar el comprobante.");

  // Primero medimos el alto necesario
  const alto = calcularAlto(ctx, data);
  canvas.width = ANCHO * ESCALA;
  canvas.height = alto * ESCALA;
  ctx.scale(ESCALA, ESCALA);

  // ====== ESTILOS ======
  ctx.fillStyle = FONDO;
  ctx.fillRect(0, 0, ANCHO, alto);

  // ====== RENDER ======
  // Contador de Y - empezamos con padding superior
  let y = MARGEN + 8;

  // ====== HEADER ======
  const negocio = data.nombreNegocio?.trim() || "Paula M control";
  ctx.fillStyle = TINTA;
  ctx.textAlign = "center";
  ctx.font = `700 18px ${familiaBase}`;
  ctx.fillText(negocio, 300, y + 15);

  y += 30;

  // ====== ESTADO ======
  const estadoTexto = data.saldoRestante && data.saldoRestante > 0 ? "PAGO PARCIAL" : "PAGO REGISTRADO";
  const selloAncho = 140;
  const selloAlto = 22;

  ctx.save();
  ctx.translate(300, y + 8);
  ctx.rotate((-1.5 * Math.PI) / 180); // -1.5 grados
  ctx.beginPath();
  ctx.roundRect(-selloAncho / 2 - 10, -11, selloAncho + 20, selloAlto, 4);
  ctx.fillStyle = ACENTO_SUAVE;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = ACENTO;
  ctx.stroke();
  ctx.fillStyle = ACENTO;
  ctx.textAlign = "center";
  ctx.font = `700 9px ${familiaBase}`;
  ctx.fillText(estadoTexto, 0, 3);
  ctx.restore();

  y += 20;

  // ====== MONTO ABONADO ======
  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 12px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("MONTO ABONADO", 300, y + 8);

  ctx.fillStyle = TINTA;
  ctx.font = `700 36px ${familiaBase}`;
  ctx.fillText(formatMoney(monto), 300, y + 35);

  y += 60;

  // ====== LÍNEA PEQUEÑA ======
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 10;

  // ====== DETALLES ======
  const col1 = MARGEN + 5;
  const col2 = (ANCHO - MARGEN) / 2 + MARGEN + 5;
  const anchoCol = (ANCHO - 2 * MARGEN) / 2 - 5;

  // Cliente
  ctx.fillStyle = TINTA_2;
  ctx.font = `500 11px ${familiaBase}`;
  ctx.textAlign = "left";
  ctx.fillText(`Cliente:  ${data.clienteNombre}`, col1, y);

  ctx.fillStyle = TINTA;
  ctx.font = `500 11px ${familiaBase}`;
  ctx.textAlign = "right";
  ctx.fillText(formatMoney(data.montoPagado), col1 + anchoCol, y);
  y += 16;

  // Fecha
  ctx.fillStyle = TINTA_2;
  ctx.font = `500 11px ${familiaBase}`;
  ctx.textAlign = "left";
  ctx.fillText(`Fecha:    ${formatDateTime(fechaISO(data.fechaPago))}`, col1, y);

  ctx.fillStyle = TINTA;
  ctx.font = `500 11px ${familiaBase}`;
  ctx.textAlign = "right";
  ctx.fillText(data.metodoPago.toUpperCase(), col1 + anchoCol, y);
  y += 16;

  // Método
  ctx.fillStyle = TINTA_2;
  ctx.font = `500 11px ${familiaBase}`;
  ctx.textAlign = "left";
  ctx.fillText(`Método:   ${data.metodoPago.toUpperCase()}`, col1, y);

  ctx.fillStyle = TINTA;
  ctx.font = `500 11px ${familiaBase}`;
  ctx.textAlign = "right";
  ctx.fillText(data.comprobanteId.slice(0, 12).toUpperCase(), col1 + anchoCol, y);
  y += 16;

  // ====== LÍNEA PEQUEÑA ======
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 12;

  // ====== SALDO ======
  const saldoTexto = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
  ctx.fillStyle = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : ACENTO;
  ctx.font = `600 13px ${FAMILIA_MONO}`;
  ctx.textAlign = "center";
  ctx.fillText(saldoTexto, 300, y + 14);
  y += 20;

  // ====== NOTAS ======
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN);
    ctx.fillStyle = TINTA_2;
    ctx.font = `400 10px ${FAMILIA_MONO}`;
    ctx.textAlign = "center";
    for (const linea of lineas) {
      ctx.fillText(linea, 300, y);
      y += 14;
    }
    y += 8;
  }

  // ====== PIE ======
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 9px ${FAMILIA_MONO}`;
  ctx.textAlign = "center";
  ctx.fillText(`COMPROBANTE ${data.comprobanteId.slice(0, 8).toUpperCase()}`, 300, y);

  // Canvas ya tiene la altura correcta (calculada al inicio)
  // Ajustamos el alto si es necesario
  const altoFinal = Math.max(alto, y + MARGEN + 15);

  if (canvas.height !== altoFinal * ESCALA) {
    const canvasFinal = document.createElement("canvas");
    const ctxFinal = canvasFinal.getContext("2d");
    if (!ctxFinal) throw new Error("No pudimos preparar el comprobante final.");

    canvasFinal.width = ANCHO * ESCALA;
    canvasFinal.height = altoFinal * ESCALA;
    ctxFinal.scale(ESCALA, ESCALA);

    y = MARGEN + 8;

    // Dibujar todo el contenido en el canvas final
    ctxFinal.fillStyle = FONDO;
    ctxFinal.fillRect(0, 0, ANCHO, altoFinal);

    // Header
    ctxFinal.fillStyle = TINTA;
    ctxFinal.textAlign = "center";
    ctxFinal.font = `700 18px ${familiaBase}`;
    ctxFinal.fillText(negocio, 300, y + 15);

    y += 30;

    // Estado
    const estadoFinal = (data.saldoRestante ?? 0) > 0.01 ? "PAGO PARCIAL" : "PAGO REGISTRADO";
    ctxFinal.save();
    ctxFinal.translate(300, y + 8);
    ctxFinal.rotate((-1.5 * Math.PI) / 180);
    ctxFinal.beginPath();
    ctxFinal.roundRect(-selloAncho / 2 - 10, -11, selloAncho + 20, selloAlto, 4);
    ctxFinal.fillStyle = ACENTO_SUAVE;
    ctxFinal.fill();
    ctxFinal.strokeStyle = ACENTO;
    ctxFinal.stroke();
    ctxFinal.fillStyle = ACENTO;
    ctxFinal.textAlign = "center";
    ctxFinal.font = `700 9px ${familiaBase}`;
    ctxFinal.fillText(estadoFinal, 0, 3);
    ctxFinal.restore();
    y += 20;

    // Monto
    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `400 12px ${familiaBase}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText("MONTO ABONADO", 300, y + 8);
    ctxFinal.fillStyle = TINTA;
    ctxFinal.font = `700 36px ${familiaBase}`;
    ctxFinal.fillText(formatMoney(monto), 300, y + 35);
    y += 60;

    // Línea divisoria
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.lineWidth = 0.5;
    ctxFinal.beginPath();
    ctxFinal.moveTo(MARGEN, y);
    ctxFinal.lineTo(ANCHO - MARGEN, y);
    ctxFinal.stroke();
    y += 10;

    // Detalles
    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `500 11px ${familiaBase}`;
    ctxFinal.textAlign = "left";
    ctxFinal.fillText(`Cliente:  ${data.clienteNombre}`, col1, y);

    ctxFinal.fillStyle = TINTA;
    ctxFinal.font = `500 11px ${familiaBase}`;
    ctxFinal.textAlign = "right";
    ctxFinal.fillText(formatMoney(monto), col1 + anchoCol, y);
    y += 16;

    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.textAlign = "left";
    ctxFinal.fillText(`Fecha:    ${formatDateTime(fechaISO(data.fechaPago))}`, col1, y);

    ctxFinal.fillStyle = TINTA;
    ctxFinal.font = `500 11px ${familiaBase}`;
    ctxFinal.textAlign = "right";
    ctxFinal.fillText(data.metodoPago.toUpperCase(), col1 + anchoCol, y);
    y += 16;

    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.textAlign = "left";
    ctxFinal.font = `500 11px ${familiaBase}`;
    ctxFinal.fillText(`Método:   ${data.metodoPago.toUpperCase()}`, col1, y);

    ctxFinal.fillStyle = TINTA;
    ctxFinal.font = `500 11px ${familiaBase}`;
    ctxFinal.textAlign = "right";
    ctxFinal.fillText(data.comprobanteId.slice(0, 12).toUpperCase(), col1 + anchoCol, y);
    y += 16;

    // Línea divisoria
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.lineWidth = 0.5;
    ctxFinal.beginPath();
    ctxFinal.moveTo(MARGEN, y);
    ctxFinal.lineTo(ANCHO - MARGEN, y);
    ctxFinal.stroke();
    y += 12;

    // Saldo
    const saldoFinal = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
    ctxFinal.fillStyle = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : ACENTO;
    ctxFinal.font = `600 13px ${FAMILIA_MONO}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText(saldoFinal, 300, y + 14);
    y += 20;

    // Notas
    if (data.notas?.trim()) {
      const lineas = envolver(ctxFinal, data.notas.trim(), ANCHO - 2 * MARGEN);
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = `400 10px ${FAMILIA_MONO}`;
      ctxFinal.textAlign = "center";
      for (const linea of lineas) {
        ctxFinal.fillText(linea, 300, y);
        y += 14;
      }
      y += 8;
    }

    // Pie
    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `400 9px ${FAMILIA_MONO}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText(`COMPROBANTE ${data.comprobanteId.slice(0, 8).toUpperCase()}`, 300, y);
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((resultado) => resolve(resultado), "image/png");
  });

  if (!blob) throw new Error("No pudimos generar la imagen del comprobante.");
  return blob;
}

/** Texto del comprobante para pegar o compartir sin imagen. */
export function mensajeReciboTexto(data: ReciboData): string {
  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  const nombre = data.clienteNombre || "cliente";

  const estado = (data.saldoRestante ?? 0) > 0.01 ? "parcialmente pagado" : "pagado";
  return `¡Hola ${nombre}! Tu pago de ${formatMoney(monto)} ha sido ${estado}. Comprobante: ${data.comprobanteId.slice(0, 8)}. - Paula M control`;
}

/**
 * Descarga el comprobante como PNG con nombre fechado.
 */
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
          text: mensaje,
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
    ? `https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`
    : `https://wa.me/?text=${encodeURIComponent(mensaje)}`;

  window.open(url, "_blank", "noopener,noreferrer");
  return "whatsapp";
}