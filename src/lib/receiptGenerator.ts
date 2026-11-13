import { formatDateTime, formatMoney, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobante de pago estilo ticket térmico POS.
 * 
 * Relación de aspecto 4:5 (600x750)
 * Layout flex con spacing entre elementos
 * Sin posición absoluta - todo fluye naturalmente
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
const ALTO = 750;
const MARGEN = 40;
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
  // Estructura: header + estado + monto + separator + filas + separator + saldo + separator + footer + code
  let alto = MARGEN * 2; // Superior

  // Header: nombre del negocio
  ctx.font = `700 20px ${FAMILIA_MONO}`;
  alto += 35;

  // Línea divisoria
  alto += 15;

  // Estado
  alto += 30;

  // Monto abonado
  ctx.font = `400 14px ${FAMILIA_MONO}`;
  alto += 22;
  ctx.font = `700 40px ${FAMILIA_MONO}`;
  alto += 55;

  // Información adicional
  ctx.font = `500 12px ${FAMILIA_MONO}`;
  alto += 20;

  // Sello
  alto += 25;

  // Línea divisoria
  alto += 15;

  // Detalles en grid
  ctx.font = `500 11px ${FAMILIA_MONO}`;
  if (data.clienteNombre) alto += 16; // Cliente
  if (data.producto?.trim()) alto += 16; // Producto
  if (data.numeroCuota && data.totalCuotas) alto += 16; // Cuota
  alto += 14; // Fecha
  alto += 14; // Método
  alto += 14; // Comprobante

  // Línea divisoria
  alto += 15;

  // Saldo restante
  const haySaldoVentaTotal = data.saldoVentaTotal !== undefined;
  ctx.font = `600 14px ${FAMILIA_MONO}`;
  alto += 22;

  // Notas (si hay)
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN);
    alto += lineas.length * 16 + 12;
  }

  // Línea divisoria
  alto += 15;

  // Pie
  ctx.font = `400 12px ${FAMILIA_MONO}`;
  alto += 20;
  ctx.font = `400 10px ${FAMILIA_MONO}`;
  alto += 14;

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
  ctx.font = `700 20px ${familiaBase}`;
  ctx.fillText(negocio, ANCHO / 2, y + 15);

  y += 35;

  // ====== ESTADO ======
  const estadoTexto = (data.saldoRestante ?? 0) > 0 ? "PAGO PARCIAL" : "PAGO REGISTRADO";
  const selloAncho = 120;
  const selloAlto = 22;

  ctx.save();
  ctx.translate(ANCHO / 2, y + 12);
  ctx.rotate((-1.5 * Math.PI) / 180); // -1.5 grados
  ctx.beginPath();
  ctx.roundRect(-selloAncho / 2 - 8, -11, selloAncho + 16, selloAlto, 3);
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

  y += 30;

  // ====== MONTO ABONADO ======
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 14px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("MONTO ABONADO", ANCHO / 2, y + 10);

  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  ctx.fillStyle = TINTA;
  ctx.font = `700 40px ${familiaBase}`;
  ctx.fillText(formatMoney(monto), ANCHO / 2, y + 35);

  y += 60;

  // ====== LÍNEA DIVISORIA ======
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 15;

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
    y += 16;
  }

  // ====== LÍNEA DIVISORIA ======
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 15;

  // ====== SALDO (sin posición absoluta) ======
  const saldoTexto = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
  ctx.fillStyle = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : ACENTO;
  ctx.font = `600 14px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText(`SALDO: ${saldoTexto}`, ANCHO / 2, y + 10);
  y += 20;

  // ====== NOTAS ======
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN);
    ctx.fillStyle = TINTA_2;
    ctx.font = `400 11px ${familiaBase}`;
    ctx.textAlign = "center";
    for (const linea of lineas) {
      ctx.fillText(linea, ANCHO / 2, y);
      y += 14;
    }
    y += 10;
  }

  // ====== PIE (sin posición absoluta) ======
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 12px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("Gracias por tu pago", ANCHO / 2, y);
  y += 18;

  ctx.font = `400 10px ${familiaBase}`;
  ctx.fillText(`COMPROBANTE ${data.comprobanteId.slice(0, 8).toUpperCase()}`, ANCHO / 2, y);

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