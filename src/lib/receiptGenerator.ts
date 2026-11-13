import { formatDateTime, formatMoney, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobante de pago estilo ticket térmico POS ultra-simple.
 * 
 * Estructura simple y a prueba de errores:
 * - Ancho: 400px
 * - Padding: 20px
 * - Fuente: Courier New monospace
 * - Sin posición absoluta
 * - Sin grid complejo
 * - Altura dinámica basada en contenido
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

const ANCHO = 400;
const MARGEN = 20;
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
 * Mide el alto necesario para renderizar todo el contenido.
 */
function calcularAlto(
  ctx: CanvasRenderingContext2D,
  data: ReciboData,
): number {
  let alto = MARGEN * 2; // Superior

  // Header: nombre del negocio
  ctx.font = `700 16px ${FAMILIA_MONO}`;
  alto += 25;

  // Línea divisoria
  alto += 12;

  // Estado
  alto += 25;

  // Monto abonado
  ctx.font = `400 12px ${FAMILIA_MONO}`;
  alto += 16;
  ctx.font = `700 28px ${FAMILIA_MONO}`;
  alto += 35;

  // Información adicional
  ctx.font = `500 12px ${FAMILIA_MONO}`;
  alto += 16;

  // Sello
  alto += 20;

  // Línea divisoria
  alto += 12;

  // Detalles en grid
  ctx.font = `500 11px ${FAMILIA_MONO}`;
  if (data.clienteNombre) alto += 14; // Cliente
  if (data.producto?.trim()) alto += 14; // Producto
  if (data.numeroCuota && data.totalCuotas) alto += 14; // Cuota
  alto += 12; // Fecha
  alto += 12; // Método
  alto += 12; // Comprobante

  // Saldo restante
  const haySaldoVentaTotal = data.saldoVentaTotal !== undefined;
  ctx.font = `600 13px ${FAMILIA_MONO}`;
  alto += 20;

  // Notas (si hay)
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN);
    alto += lineas.length * 14 + 10;
  }

  // Pie
  ctx.font = `400 10px ${FAMILIA_MONO}`;
  alto += 12;
  ctx.font = `400 9px ${FAMILIA_MONO}`;
  alto += 10;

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
  ctx.font = `700 16px ${familiaBase}`;
  ctx.fillText(negocio, ANCHO / 2, y + 12);

  y += 25;

  // ====== ESTADO ======
  const estadoTexto = (data.saldoRestante ?? 0) > 0 ? "PAGO PARCIAL" : "PAGO REGISTRADO";
  const selloAncho = 120;
  const selloAlto = 18;

  ctx.save();
  ctx.translate(ANCHO / 2, y + 8);
  ctx.rotate((-1.5 * Math.PI) / 180); // -1.5 grados
  ctx.beginPath();
  ctx.roundRect(-selloAncho / 2 - 8, -9, selloAncho + 16, selloAlto, 3);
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

  y += 22;

  // ====== MONTO ABONADO ======
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 12px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("MONTO ABONADO", ANCHO / 2, y + 8);

  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  ctx.fillStyle = TINTA;
  ctx.font = `700 28px ${familiaBase}`;
  ctx.fillText(formatMoney(monto), ANCHO / 2, y + 30);

  y += 50;

  // ====== LÍNEA DIVISORIA ======
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 10;

  // ====== FILAS DETALLadas ======
  const filas = [
    { label: "CLIENTE:", valor: data.clienteNombre },
    ...(data.producto?.trim() ? [{ label: "PRODUCTO:", valor: data.producto.trim() }] : []),
    ...(data.numeroCuota && data.totalCuotas ? [{ label: "CUOTA:", valor: `${data.numeroCuota} de ${data.totalCuotas}` }] : []),
    { label: "FECHA:", valor: formatDateTime(fechaISO(data.fechaPago)) },
    { label: "MÉTODO:", valor: data.metodoPago.toUpperCase() },
    { label: "COMPROBANTE:", valor: data.comprobanteId.slice(0, 12).toUpperCase() },
  ];

  for (const fila of filas) {
    ctx.fillStyle = TINTA_2;
    ctx.font = `500 11px ${familiaBase}`;
    ctx.textAlign = "left";
    ctx.fillText(`${fila.label} ${fila.valor}`, MARGEN, y);
    y += 14;
  }

  // ====== LÍNEA DIVISORIA ======
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 10;

  // ====== SALDO ======
  const saldoTexto = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
  ctx.fillStyle = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : ACENTO;
  ctx.font = `600 13px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText(`SALDO: ${saldoTexto}`, ANCHO / 2, y + 10);
  y += 18;

  // ====== NOTAS ======
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN);
    ctx.fillStyle = TINTA_2;
    ctx.font = `400 10px ${familiaBase}`;
    ctx.textAlign = "center";
    for (const linea of lineas) {
      ctx.fillText(linea, ANCHO / 2, y);
      y += 12;
    }
    y += 8;
  }

  // ====== PIE ======
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 10px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("Gracias por tu pago", ANCHO / 2, y);
  y += 14;

  ctx.font = `400 9px ${familiaBase}`;
  ctx.fillText(`COMPROBANTE ${data.comprobanteId.slice(0, 8).toUpperCase()}`, ANCHO / 2, y);

  // Canvas ya tiene la altura correcta (calculada al inicio)
  // Ajustamos el alto si es necesario
  const altoFinal = Math.max(alto, y + MARGEN + 8);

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
    ctxFinal.font = `700 16px ${familiaBase}`;
    ctxFinal.fillText(negocio, ANCHO / 2, y + 12);
    y += 25;

    // Estado
    const estadoFinal = (data.saldoRestante ?? 0) > 0.01 ? "PAGO PARCIAL" : "PAGO REGISTRADO";
    ctxFinal.save();
    ctxFinal.translate(ANCHO / 2, y + 8);
    ctxFinal.rotate((-1.5 * Math.PI) / 180);
    ctxFinal.beginPath();
    ctxFinal.roundRect(-selloAncho / 2 - 8, -9, selloAncho + 16, selloAlto, 3);
    ctxFinal.fillStyle = ACENTO_SUAVE;
    ctxFinal.fill();
    ctxFinal.strokeStyle = ACENTO;
    ctxFinal.stroke();
    ctxFinal.fillStyle = ACENTO;
    ctxFinal.textAlign = "center";
    ctxFinal.font = `700 9px ${familiaBase}`;
    ctxFinal.fillText(estadoFinal, 0, 3);
    ctxFinal.restore();
    y += 22;

    // Monto
    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `400 12px ${familiaBase}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText("MONTO ABONADO", ANCHO / 2, y + 8);
    ctxFinal.fillStyle = TINTA;
    ctxFinal.font = `700 28px ${familiaBase}`;
    ctxFinal.fillText(formatMoney(monto), ANCHO / 2, y + 30);
    y += 50;

    // Línea divisoria
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.lineWidth = 0.5;
    ctxFinal.beginPath();
    ctxFinal.moveTo(MARGEN, y);
    ctxFinal.lineTo(ANCHO - MARGEN, y);
    ctxFinal.stroke();
    y += 10;

    // Filas
    for (const fila of filas) {
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = `500 11px ${familiaBase}`;
      ctxFinal.textAlign = "left";
      ctxFinal.fillText(`${fila.label} ${fila.valor}`, MARGEN, y);
      y += 14;
    }

    // Línea divisoria
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.lineWidth = 0.5;
    ctxFinal.beginPath();
    ctxFinal.moveTo(MARGEN, y);
    ctxFinal.lineTo(ANCHO - MARGEN, y);
    ctxFinal.stroke();
    y += 10;

    // Saldo
    const saldoFinal = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
    ctxFinal.fillStyle = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : ACENTO;
    ctxFinal.font = `600 13px ${familiaBase}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText(`SALDO: ${saldoFinal}`, ANCHO / 2, y + 10);
    y += 18;

    // Notas
    if (data.notas?.trim()) {
      const lineas = envolver(ctxFinal, data.notas.trim(), ANCHO - 2 * MARGEN);
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = `400 10px ${familiaBase}`;
      ctxFinal.textAlign = "center";
      for (const linea of lineas) {
        ctxFinal.fillText(linea, ANCHO / 2, y);
        y += 12;
      }
      y += 8;
    }

    // Pie
    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `400 10px ${familiaBase}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText("Gracias por tu pago", ANCHO / 2, y);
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