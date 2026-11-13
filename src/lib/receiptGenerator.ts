import { formatDateTime, formatMoney, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobante de pago en imagen — estilo POS/terminal de pago.
 *
 * Diseño compacto (600x800px), optimizado para móvil y WhatsApp.
 * Dibujado a mano sobre canvas (sin librerías, 100% offline) a 3x para máxima nitidez.
 * Estética tipo POS/terminal de pago: limpio, compacto, profesional.
 *
 * LAYOUT ROBUSTO:
 * - Contenedor principal con padding: 40px
 * - Fila del monto: "MONTO ABONADO" arriba, valor abajo con margin-bottom
 * - Sello "PAGO REGISTRADO" en el flujo normal (no position: absolute)
 * - Grid 1fr 1fr para filas de datos
 * - Canvas altura autoajustable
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
const ACENTO = "#059669";
const ACENTO_SUAVE = "#ECFDF5";
const ACENTO_FUERTE = "#047857";
const PELIGRO = "#DC2626";
const ACENTO_CLARO = "#D1FAE5";

const ANCHO = 600;
const MARGEN = 40;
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

/** Parte un texto en líneas que entren en el ancho disponible. */
function envolver(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxAncho: number,
  familiaBase: string,
): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of palabras) {
    const candidato = actual ? `${actual} ${palabra}` : palabra;
    ctx.font = `400 14px ${familiaBase}`;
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
  familiaBase: string,
): number {
  const anchoUtil = ANCHO - 2 * MARGEN;

  // Altura acumulada
  let alto = MARGEN * 2; // Superior

  // Header: logo + nombre negocio
  ctx.font = `700 22px ${familiaBase}`;
  alto += 60; // Logo y nombre
  ctx.font = `700 14px ${familiaBase}`;

  // Línea divisoria
  alto += 20;

  // Estado: "✓ PAGO REGISTRADO"
  alto += 40;

  // Monto abonado: "MONTO ABONADO" + valor
  ctx.font = `400 14px ${familiaBase}`;
  alto += 30;
  ctx.font = `700 52px ${familiaBase}`;
  alto += 60;

  // Cuota info
  ctx.font = `500 14px ${familiaBase}`;
  alto += 30;

  // Sello PAGO REGISTRADO (rotated badge, measured as bounding box)
  alto += 30;

  // Línea divisoria
  alto += 30;

  // Detalles en grid
  ctx.font = `500 11px ${familiaBase}`;
  alto += 30; // Cliente
  alto += 30; // Producto (si existe)
  alto += 30; // Total de la venta (si existe)
  alto += 22; // Fecha
  alto += 22; // Método
  alto += 22; // Comprobante

  // Saldo restante
  const haySaldoVentaTotal = data.saldoVentaTotal !== undefined;
  ctx.font = `600 16px ${familiaBase}`;
  if (haySaldoVentaTotal) {
    const deudaTotal = Math.max(0, Number(data.saldoVentaTotal) || 0);
    alto += 40;
  } else {
    alto += 40;
  }

  // Notas (si hay)
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), anchoUtil, familiaBase);
    alto += lineas.length * 22 + 20;
  } else {
    alto += 20;
  }

  // Pie
  ctx.font = `400 11px ${familiaBase}`;
  alto += 24;
  ctx.font = `400 10px ${familiaBase}`;
  alto += 20;
  ctx.font = `400 10px ${familiaBase}`;
  alto += 40; // Pie final

  return alto + MARGEN * 2;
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

  const familiaBase = "system-ui, -apple-system, sans-serif";

  // Crear canvas con altura calculada
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No pudimos preparar el comprobante.");

  // Primero medimos el alto necesario
  const alto = calcularAlto(ctx, data, familiaBase);
  canvas.width = ANCHO * ESCALA;
  canvas.height = alto * ESCALA;
  ctx.scale(ESCALA, ESCALA);

  // ====== ESTILOS ======
  ctx.fillStyle = FONDO;
  ctx.fillRect(0, 0, ANCHO, alto);

  // Tarjeta blanca con borde redondeado
  ctx.fillStyle = FONDO;
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(MARGEN, MARGEN, ANCHO - 2 * MARGEN, alto - 2 * MARGEN, 16);
  ctx.stroke();

  ctx.textBaseline = "alphabetic";

  // ====== RENDER ======
  // Contador de Y - empezamos con padding superior
  let y = MARGEN + 20;

  // ====== HEADER ======
  // Logo + Nombre del negocio (centrados)
  const negocio = data.nombreNegocio?.trim() || "Paula M control";
  ctx.fillStyle = TINTA;
  ctx.textAlign = "center";
  ctx.font = `700 22px ${familiaBase}`;
  ctx.fillText("💳", 300, y + 50);
  ctx.font = `700 20px ${familiaBase}`;
  ctx.fillText(negocio, 300, y + 90);

  y += 100;

  // Línea divisoria
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 20;

  // ====== ESTADO ======
  ctx.fillStyle = ACENTO;
  ctx.font = `600 14px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("✓ PAGO REGISTRADO", 300, y + 15);

  y += 40;

  // ====== MONTO ABONADO ======
  // Etiqueta "MONTO ABONADO"
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 14px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("MONTO ABONADO", 300, y + 10);

  // Valor del monto (más grande, con margin-bottom implícito por espacio)
  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  ctx.fillStyle = TINTA;
  ctx.font = `700 52px ${familiaBase}`;
  ctx.fillText(formatMoney(monto), 300, y + 65);

  y += 90;

  // ====== CUOTA INFO ======
  if (data.totalCuotas > 0) {
    ctx.fillStyle = TINTA_2;
    ctx.font = `500 14px ${familiaBase}`;
    ctx.textAlign = "center";
    ctx.fillText(
      `Cuota ${data.numeroCuota} de ${data.totalCuotas}`,
      300,
      y + 20
    );
    y += 40;
  }

  // ====== SELLO PAGO REGISTRADO (en el flujo, no absolute) ======
  // El sello va centrado debajo del monto, antes de la línea divisoria
  // Usamos un ancho constante para el sello (aproximado para "PAGO REGISTRADO    ")
  const selloTexto = "PAGO REGISTRADO";
  const selloAncho = 150; // Valor constante basado en medida promedio
  const selloAlto = 26;

  ctx.save();
  ctx.translate(300, y + 15);
  ctx.rotate((-1.5 * Math.PI) / 180); // -1.5 grados
  ctx.beginPath();
  ctx.roundRect(-selloAncho / 2 - 12, -13, selloAncho + 24, selloAlto, 6);
  ctx.fillStyle = ACENTO_SUAVE;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ACENTO;
  ctx.stroke();
  ctx.fillStyle = ACENTO;
  ctx.textAlign = "center";
  ctx.font = `700 10px ${familiaBase}`;
  ctx.fillText(selloTexto, 0, 4);
  ctx.restore();

  y += 50;

  // Línea divisoria
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(ANCHO - MARGEN, y);
  ctx.stroke();

  y += 30;

  // ====== DETALLES EN GRID ======
  // Configuramos grid: 2 columnas, 10px gap
  const col1 = MARGEN + 10;
  const col2 = (ANCHO - MARGEN) / 2 + MARGEN + 10;
  const anchoCol = (ANCHO - 2 * MARGEN) / 2 - 10;
  let filaActual = y;
  const espacioFila = 30;

  const filaEtiquetaValor = (label: string, valor: string, destacada = false) => {
    // Etiqueta en columna 1
    ctx.fillStyle = TINTA_2;
    ctx.font = "500 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(label.toUpperCase(), col1, filaActual);

    // Valor en columna 2
    ctx.fillStyle = TINTA;
    ctx.font = destacada ? "600 14px Georgia, serif" : "600 15px Georgia, serif";
    ctx.textAlign = "right";
    ctx.fillText(valor, col1 + anchoCol, filaActual);

    return espacioFila;
  };

  // Cliente
  filaActual += filaEtiquetaValor("Cliente", data.clienteNombre);

  // Producto (si existe)
  if (data.producto?.trim()) {
    filaActual += filaEtiquetaValor("Producto", data.producto.trim());
  }

  // Total de la venta (si existe)
  if (data.totalVenta && data.totalVenta > 0) {
    filaActual += filaEtiquetaValor("Total del crédito", formatMoney(data.totalVenta));
  }

  // Fecha
  filaActual += filaEtiquetaValor("Fecha", formatDateTime(fechaISO(data.fechaPago)));

  // Método
  filaActual += filaEtiquetaValor("Método", data.metodoPago.toUpperCase());

  // Comprobante
  filaActual += filaEtiquetaValor("Comprobante", data.comprobanteId.slice(0, 12).toUpperCase());

  // ====== SALDO RESTANTES ======
  const haySaldoVentaTotal = data.saldoVentaTotal !== undefined;
  ctx.font = `600 16px Georgia, serif`;

  if (haySaldoVentaTotal) {
    const deudaTotal = Math.max(0, Number(data.saldoVentaTotal) || 0);
    const saldoTexto = deudaTotal <= 0.01 ? "Sin deuda pendiente" : formatMoney(deudaTotal);
    ctx.fillStyle = deudaTotal <= 0.01 ? ACENTO : PELIGRO;
    ctx.textAlign = "center";
    ctx.fillText(saldoTexto, 300, filaActual + 30);
    filaActual += 50;
  } else {
    const saldoTexto = data.saldoRestante > 0.01 ? formatMoney(data.saldoRestante) : "Cuota saldada";
    ctx.fillStyle = data.saldoRestante > 0.01 ? PELIGRO : ACENTO;
    ctx.textAlign = "center";
    ctx.fillText(saldoTexto, 300, filaActual + 30);
    filaActual += 50;
  }

  // ====== NOTAS ======
  if (data.notas?.trim()) {
    ctx.fillStyle = TINTA_2;
    ctx.font = `400 13px ${familiaBase}`;
    ctx.textAlign = "center";
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN, familiaBase);
    for (const linea of lineas) {
      ctx.fillText(linea, 300, filaActual);
      filaActual += 22;
    }
    filaActual += 20;
  }

  // ====== PIE ======
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 11px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("Gracias por tu pago", 300, filaActual);
  filaActual += 24;

  ctx.font = `400 10px ${familiaBase}`;
  ctx.fillText(
    `Comprobante ${data.comprobanteId.slice(0, 8).toUpperCase()} · ${formatDateTime(fechaISO(data.fechaPago))}`,
    300,
    filaActual
  );
  filaActual += 20;

  ctx.fillStyle = "#94A3B8";
  ctx.font = `400 10px ${familiaBase}`;
  ctx.fillText("Emitido con Paula M control", 300, filaActual);

  // Canvas ya tiene la altura correcta (calculada al inicio)
  // Ajustamos el alto si es necesario
  const altoFinal = Math.max(alto, filaActual + MARGEN + 20);

  if (canvas.height !== altoFinal * ESCALA) {
    const canvasFinal = document.createElement("canvas");
    const ctxFinal = canvasFinal.getContext("2d");
    if (!ctxFinal) throw new Error("No pudimos preparar el comprobante final.");

    canvasFinal.width = ANCHO * ESCALA;
    canvasFinal.height = altoFinal * ESCALA;
    ctxFinal.scale(ESCALA, ESCALA);

    // Dibujar todo el contenido en el canvas final
    ctxFinal.fillStyle = FONDO;
    ctxFinal.fillRect(0, 0, ANCHO, altoFinal);

    // Tarjeta con borde
    ctxFinal.fillStyle = FONDO;
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.lineWidth = 1;
    ctxFinal.beginPath();
    ctxFinal.roundRect(MARGEN, MARGEN, ANCHO - 2 * MARGEN, altoFinal - 2 * MARGEN, 16);
    ctxFinal.stroke();

    // Redibujamos todo el contenido
    y = MARGEN + 20;

    // Header
    ctxFinal.fillStyle = TINTA;
    ctxFinal.textAlign = "center";
    ctxFinal.font = `700 22px ${familiaBase}`;
    ctxFinal.fillText("💳", 300, y + 50);
    ctxFinal.font = `700 20px ${familiaBase}`;
    ctxFinal.fillText(negocio, 300, y + 90);

    y += 100;
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.lineWidth = 1;
    ctxFinal.beginPath();
    ctxFinal.moveTo(MARGEN, y);
    ctxFinal.lineTo(ANCHO - MARGEN, y);
    ctxFinal.stroke();
    y += 20;

    // Estado
    ctxFinal.fillStyle = ACENTO;
    ctxFinal.font = `600 14px ${familiaBase}`;
    ctxFinal.fillText("✓ PAGO REGISTRADO", 300, y + 15);
    y += 40;

    // Monto
    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `400 14px ${familiaBase}`;
    ctxFinal.fillText("MONTO ABONADO", 300, y + 10);
    ctxFinal.fillStyle = TINTA;
    ctxFinal.font = `700 52px ${familiaBase}`;
    ctxFinal.fillText(formatMoney(monto), 300, y + 65);
    y += 90;

    // Cuota
    if (data.totalCuotas > 0) {
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = `500 14px ${familiaBase}`;
      ctxFinal.fillText(`Cuota ${data.numeroCuota} de ${data.totalCuotas}`, 300, y + 20);
      y += 40;
    }

    // Sello
    ctxFinal.save();
    ctxFinal.translate(300, y + 15);
    ctxFinal.rotate((-1.5 * Math.PI) / 180);
    ctxFinal.font = `700 10px ${familiaBase}`;
    ctxFinal.beginPath();
    ctxFinal.roundRect(-selloAncho / 2 - 12, -13, selloAncho + 24, selloAlto, 6);
    ctxFinal.fillStyle = ACENTO_SUAVE;
    ctxFinal.fill();
    ctxFinal.strokeStyle = ACENTO;
    ctxFinal.stroke();
    ctxFinal.fillStyle = ACENTO;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText("PAGO REGISTRADO", 0, 4);
    ctxFinal.restore();
    y += 50;

    // Línea divisoria
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.beginPath();
    ctxFinal.moveTo(MARGEN, y);
    ctxFinal.lineTo(ANCHO - MARGEN, y);
    ctxFinal.stroke();
    y += 30;

    // Detalles en grid
    const col1 = MARGEN + 10;
    const col2 = (ANCHO - MARGEN) / 2 + MARGEN + 10;
    const anchoCol = (ANCHO - 2 * MARGEN) / 2 - 10;
    let filaActualDetail = y;

    const dibujarFila = (label: string, valor: string, destacada = false) => {
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = "500 11px system-ui, -apple-system, sans-serif";
      ctxFinal.textAlign = "left";
      ctxFinal.fillText(label.toUpperCase(), col1, filaActualDetail);

      ctxFinal.fillStyle = TINTA;
      ctxFinal.font = destacada ? "600 14px Georgia, serif" : "600 15px Georgia, serif";
      ctxFinal.textAlign = "right";
      ctxFinal.fillText(valor, col1 + anchoCol, filaActualDetail);

      return 30;
    };

    filaActualDetail += dibujarFila("Cliente", data.clienteNombre);

    if (data.producto?.trim()) {
      filaActualDetail += dibujarFila("Producto", data.producto.trim());
    }

    if (data.totalVenta && data.totalVenta > 0) {
      filaActualDetail += dibujarFila("Total del crédito", formatMoney(data.totalVenta));
    }

    filaActualDetail += dibujarFila("Fecha", formatDateTime(fechaISO(data.fechaPago)));
    filaActualDetail += dibujarFila("Método", data.metodoPago.toUpperCase());
    filaActualDetail += dibujarFila("Comprobante", data.comprobanteId.slice(0, 12).toUpperCase());

    if (haySaldoVentaTotal) {
      const deudaTotal = Math.max(0, Number(data.saldoVentaTotal) || 0);
      const saldoTexto = deudaTotal <= 0.01 ? "Sin deuda pendiente" : formatMoney(deudaTotal);
      ctxFinal.fillStyle = deudaTotal <= 0.01 ? ACENTO : PELIGRO;
      ctxFinal.font = `600 16px Georgia, serif`;
      ctxFinal.textAlign = "center";
      ctxFinal.fillText(saldoTexto, 300, filaActualDetail + 30);
      filaActualDetail += 50;
    } else {
      const saldoTexto = data.saldoRestante > 0.01 ? formatMoney(data.saldoRestante) : "Cuota saldada";
      ctxFinal.fillStyle = data.saldoRestante > 0.01 ? PELIGRO : ACENTO;
      ctxFinal.font = `600 16px Georgia, serif`;
      ctxFinal.textAlign = "center";
      ctxFinal.fillText(saldoTexto, 300, filaActualDetail + 30);
      filaActualDetail += 50;
    }

    if (data.notas?.trim()) {
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = `400 13px ${familiaBase}`;
      ctxFinal.textAlign = "center";
      const lineas = envolver(ctxFinal, data.notas.trim(), ANCHO - 2 * MARGEN, familiaBase);
      for (const linea of lineas) {
        ctxFinal.fillText(linea, 300, filaActualDetail);
        filaActualDetail += 22;
      }
      filaActualDetail += 20;
    }

    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `400 11px ${familiaBase}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText("Gracias por tu pago", 300, filaActualDetail);
    ctxFinal.font = `400 10px ${familiaBase}`;
    ctxFinal.fillText(
      `Comprobante ${data.comprobanteId.slice(0, 8).toUpperCase()} · ${formatDateTime(fechaISO(data.fechaPago))}`,
      300,
      filaActualDetail + 24
    );
    ctxFinal.fillStyle = "#94A3B8";
    ctxFinal.font = `400 10px ${familiaBase}`;
    ctxFinal.fillText("Emitido con Paula M control", 300, filaActualDetail + 44);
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

  return `¡Hola ${nombre}! Aquí tienes tu comprobante de pago de ${formatMoney(monto)}. ¡Gracias por tu pago! - Paula M control`;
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
  const mensaje = `¡Hola ${data.clienteNombre}! Aquí tienes tu comprobante de pago de ${formatMoney(data.montoPagado)}. ¡Gracias por tu pago! - Paula M control`;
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