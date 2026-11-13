import { formatDateTime, formatMoney, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobante de pago/venta en imagen — estilo POS Premium.
 * 
 * Diseño limpio y profesional:
 * - Ancho fijo: 600px
 * - Padding uniforme: 40px
 * - El "MONTO ABONADO" es protagonista con tipografía grande
 * - Un solo sello verde "PAGO REGISTRADO" o estado correspondiente
 * - Sin emojis, solo texto limpio
 * - Escala 3x para máxima nitidez en WhatsApp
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

/* Colores — paleta POS premium */
const FONDO = "#FFFFFF";
const SUPERFICIE = "#F8FAFC";
const TINTA = "#0F172A";
const TINTA_2 = "#334155";
const TINTA_3 = "#64748B";
const LINEA = "#E2E8F0";
const ACENTO = "#059669";
const ACENTO_SUAVE = "#ECFDF5";
const PELIGRO = "#DC2626";

const ANCHO = 600;
const MARGEN = 40;
const ESCALA = 3; // 3x para máxima nitidez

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
  tipo: "pago" | "venta",
): number {
  const anchoUtil = ANCHO - 2 * MARGEN;

  // Altura acumulada
  let alto = MARGEN * 2; // Superior

  // Header: nombre del negocio
  ctx.font = `700 20px ${familiaBase}`;
  alto += 50; // Nombre

  // Línea divisoria
  alto += 20;

  // Estado
  alto += 40;

  // Monto abonado o total
  ctx.font = `400 14px ${familiaBase}`;
  alto += 30;
  ctx.font = `700 52px ${familiaBase}`;
  alto += 60;

  // Información adicional
  ctx.font = `500 14px ${familiaBase}`;
  alto += 30;

  // Sello
  alto += 30;

  // Línea divisoria
  alto += 30;

  // Detalles en grid
  ctx.font = `500 11px ${familiaBase}`;
  alto += 30; // Cliente
  alto += 30; // Producto (si existe)
  if (tipo === "venta" && (data.totalVenta || data.numeroCuota)) {
    alto += 30; // Total de la venta / Cuotas
  }
  alto += 22; // Fecha
  alto += 22; // Método
  alto += 22; // Comprobante

  // Saldo restante
  const haySaldoVentaTotal = data.saldoVentaTotal !== undefined;
  ctx.font = `600 16px ${familiaBase}`;
  alto += 40;

  // Cronograma (solo en ticket de venta)
  if (tipo === "venta") {
    const cuotas = data.totalCuotas || 0;
    for (let i = 1; i <= Math.min(cuotas, 6); i++) {
      ctx.font = `500 12px ${familiaBase}`;
      alto += 20;
    }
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
export async function generarImagenRecibo(data: ReciboData, tipo: "pago" | "venta" = "pago"): Promise<Blob> {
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
  const alto = calcularAlto(ctx, data, familiaBase, tipo);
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
  const negocio = data.nombreNegocio?.trim() || "Paula M control";
  ctx.fillStyle = TINTA;
  ctx.textAlign = "center";
  ctx.font = `700 20px ${familiaBase}`;
  ctx.fillText(negocio, 300, y + 50);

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
  const estadoTexto = tipo === "pago" ? "PAGO REGISTRADO" : "VENTA REGISTRADA";
  ctx.fillStyle = ACENTO;
  ctx.font = `600 14px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText(estadoTexto, 300, y + 15);

  y += 40;

  // ====== MONTO ABONADO ======
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 14px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText(tipo === "pago" ? "MONTO ABONADO" : "TOTAL DE LA VENTA", 300, y + 10);

  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  ctx.fillStyle = TINTA;
  ctx.font = `700 52px ${familiaBase}`;
  ctx.fillText(formatMoney(monto), 300, y + 65);

  y += 90;

  // ====== INFORMACIÓN ADICIONAL ======
  if (tipo === "pago" && data.totalCuotas && data.totalCuotas > 0) {
    ctx.fillStyle = TINTA_2;
    ctx.font = `500 14px ${familiaBase}`;
    ctx.textAlign = "center";
    ctx.fillText(
      `Cuota ${data.numeroCuota || 1} de ${data.totalCuotas}`,
      300,
      y + 20
    );
    y += 40;
  }

  // ====== SELLO PREMIUM ======
  const selloTexto = estadoTexto;
  const selloAncho = 150;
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
  const col1 = MARGEN + 10;
  const col2 = (ANCHO - MARGEN) / 2 + MARGEN + 10;
  const anchoCol = (ANCHO - 2 * MARGEN) / 2 - 10;

  const dibujarFila = (label: string, valor: string, destacada = false) => {
    // Etiqueta en columna 1
    ctx.fillStyle = TINTA_2;
    ctx.font = "500 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(label.toUpperCase(), col1, y);

    // Valor en columna 2
    ctx.fillStyle = destacada ? ACENTO : TINTA;
    ctx.font = destacada ? "600 14px Georgia, serif" : "600 15px Georgia, serif";
    ctx.textAlign = "right";
    ctx.fillText(valor, col1 + anchoCol, y);

    y += 30;
  };

  // Cliente
  dibujarFila("Cliente", data.clienteNombre);

  // Producto (si existe)
  if (data.producto?.trim()) {
    dibujarFila("Producto", data.producto.trim());
  }

  // Total de la venta / Cuotas (solo en ticket de venta o si hay datos)
  if (tipo === "venta") {
    if (data.totalVenta && data.totalVenta > 0) {
      dibujarFila("Total del crédito", formatMoney(data.totalVenta), true);
    }
    if (data.totalCuotas && data.totalCuotas > 0) {
      dibujarFila("Cuotas", `${data.numeroCuota} de ${data.totalCuotas}`, true);
    }
  }

  // Fecha
  dibujarFila("Fecha", formatDateTime(fechaISO(data.fechaPago)));

  // Método
  dibujarFila("Método", data.metodoPago.toUpperCase());

  // Comprobante
  dibujarFila("Comprobante", data.comprobanteId.slice(0, 12).toUpperCase());

  // ====== SALDO RESTANTE ======
  const haySaldoVentaTotal = data.saldoVentaTotal !== undefined;
  ctx.font = `600 16px Georgia, serif`;

  if (haySaldoVentaTotal) {
    const deudaTotal = Math.max(0, Number(data.saldoVentaTotal) || 0);
    const saldoTexto = deudaTotal <= 0.01 ? "Sin deuda pendiente" : formatMoney(deudaTotal);
    ctx.fillStyle = deudaTotal <= 0.01 ? ACENTO : PELIGRO;
    ctx.textAlign = "center";
    ctx.fillText(saldoTexto, 300, y + 30);
    y += 50;
  } else if (data.saldoRestante !== undefined) {
    const saldoTexto = data.saldoRestante > 0.01 ? formatMoney(data.saldoRestante) : "Cuota saldada";
    ctx.fillStyle = data.saldoRestante > 0.01 ? PELIGRO : ACENTO;
    ctx.textAlign = "center";
    ctx.fillText(saldoTexto, 300, y + 30);
    y += 50;
  }

  // ====== CRONOGRAMA DE CUOTAS ======
  if (tipo === "venta" && (data.totalCuotas || 0) > 0) {
    ctx.font = `500 12px system-ui, -apple-system, sans-serif`;
    const cuotas = data.totalCuotas || 1;
    y += 10;
    for (let i = 1; i <= Math.min(cuotas, 6); i++) {
      ctx.fillStyle = TINTA_2;
      ctx.textAlign = "center";
      ctx.fillText(`Cuota ${i} • Fecha: _____`, 300, y);
      y += 20;
    }
    if (cuotas > 6) {
      ctx.fillStyle = TINTA_3;
      ctx.fillText(`(+ ${cuotas - 6} cuotas más)`, 300, y + 10);
      y += 20;
    }
  }

  // ====== NOTAS ======
  if (data.notas?.trim()) {
    ctx.fillStyle = TINTA_2;
    ctx.font = `400 13px ${familiaBase}`;
    ctx.textAlign = "center";
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN, familiaBase);
    for (const linea of lineas) {
      ctx.fillText(linea, 300, y);
      y += 22;
    }
    y += 20;
  }

  // ====== PIE ======
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 11px ${familiaBase}`;
  ctx.textAlign = "center";
  ctx.fillText("Gracias por tu negocio", 300, y);
  y += 24;

  ctx.font = `400 10px ${familiaBase}`;
  ctx.fillText(
    `Comprobante ${data.comprobanteId.slice(0, 8).toUpperCase()} · ${formatDateTime(fechaISO(data.fechaPago))}`,
    300,
    y
  );
  y += 20;

  ctx.fillStyle = "#94A3B8";
  ctx.font = `400 10px ${familiaBase}`;
  ctx.fillText("Emitido con Paula M control", 300, y);

  // Canvas ya tiene la altura correcta (calculada al inicio)
  // Ajustamos el alto si es necesario
  const altoFinal = Math.max(alto, y + MARGEN + 20);

  if (canvas.height !== altoFinal * ESCALA) {
    const canvasFinal = document.createElement("canvas");
    const ctxFinal = canvasFinal.getContext("2d");
    if (!ctxFinal) throw new Error("No pudimos preparar el comprobante final.");

    canvasFinal.width = ANCHO * ESCALA;
    canvasFinal.height = altoFinal * ESCALA;
    ctxFinal.scale(ESCALA, ESCALA);

    // Dibujar todo el contenido en el canvas final
    y = MARGEN + 20;

    ctxFinal.fillStyle = FONDO;
    ctxFinal.fillRect(0, 0, ANCHO, altoFinal);

    // Tarjeta con borde
    ctxFinal.fillStyle = FONDO;
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.lineWidth = 1;
    ctxFinal.beginPath();
    ctxFinal.roundRect(MARGEN, MARGEN, ANCHO - 2 * MARGEN, altoFinal - 2 * MARGEN, 16);
    ctxFinal.stroke();

    // Header
    ctxFinal.fillStyle = TINTA;
    ctxFinal.textAlign = "center";
    ctxFinal.font = `700 20px ${familiaBase}`;
    ctxFinal.fillText(negocio, 300, y + 50);

    y += 100;
    ctxFinal.strokeStyle = LINEA;
    ctxFinal.lineWidth = 1;
    ctxFinal.beginPath();
    ctxFinal.moveTo(MARGEN, y);
    ctxFinal.lineTo(ANCHO - MARGEN, y);
    ctxFinal.stroke();
    y += 20;

    // Estado
    const estadoFinal = tipo === "pago" ? "PAGO REGISTRADO" : "VENTA REGISTRADA";
    ctxFinal.fillStyle = ACENTO;
    ctxFinal.font = `600 14px ${familiaBase}`;
    ctxFinal.fillText(estadoFinal, 300, y + 15);
    y += 40;

    // Monto
    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `400 14px ${familiaBase}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText(tipo === "pago" ? "MONTO ABONADO" : "TOTAL DE LA VENTA", 300, y + 10);
    ctxFinal.fillStyle = TINTA;
    ctxFinal.font = `700 52px ${familiaBase}`;
    ctxFinal.fillText(formatMoney(monto), 300, y + 65);
    y += 90;

    // Información adicional
    if (tipo === "pago" && data.totalCuotas && data.totalCuotas > 0) {
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = `500 14px ${familiaBase}`;
      ctxFinal.textAlign = "center";
      ctxFinal.fillText(`Cuota ${data.numeroCuota || 1} de ${data.totalCuotas}`, 300, y + 20);
      y += 40;
    }

    // Sello premium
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
    ctxFinal.fillText(estadoFinal, 0, 4);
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
    const col1Final = MARGEN + 10;
    const anchoColFinal = (ANCHO - 2 * MARGEN) / 2 - 10;

    const dibujarFilaFinal = (label: string, valor: string, destacada = false) => {
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = "500 11px system-ui, -apple-system, sans-serif";
      ctxFinal.textAlign = "left";
      ctxFinal.fillText(label.toUpperCase(), col1Final, y);
      ctxFinal.fillStyle = destacada ? ACENTO : TINTA;
      ctxFinal.font = destacada ? "600 14px Georgia, serif" : "600 15px Georgia, serif";
      ctxFinal.textAlign = "right";
      ctxFinal.fillText(valor, col1Final + anchoColFinal, y);
      y += 30;
    };

    dibujarFilaFinal("Cliente", data.clienteNombre);

    if (data.producto?.trim()) {
      dibujarFilaFinal("Producto", data.producto.trim());
    }

    if (tipo === "venta") {
      if (data.totalVenta && data.totalVenta > 0) {
        dibujarFilaFinal("Total del crédito", formatMoney(data.totalVenta), true);
      }
      if (data.totalCuotas && data.totalCuotas > 0) {
        dibujarFilaFinal("Cuotas", `${data.numeroCuota} de ${data.totalCuotas}`, true);
      }
    }

    dibujarFilaFinal("Fecha", formatDateTime(fechaISO(data.fechaPago)));
    dibujarFilaFinal("Método", data.metodoPago.toUpperCase());
    dibujarFilaFinal("Comprobante", data.comprobanteId.slice(0, 12).toUpperCase());

    if (haySaldoVentaTotal) {
      const deudaTotal = Math.max(0, Number(data.saldoVentaTotal) || 0);
      const saldoTexto = deudaTotal <= 0.01 ? "Sin deuda pendiente" : formatMoney(deudaTotal);
      ctxFinal.fillStyle = deudaTotal <= 0.01 ? ACENTO : PELIGRO;
      ctxFinal.font = `600 16px Georgia, serif`;
      ctxFinal.textAlign = "center";
      ctxFinal.fillText(saldoTexto, 300, y + 30);
      y += 50;
    } else if (data.saldoRestante !== undefined) {
      const saldoTexto = data.saldoRestante > 0.01 ? formatMoney(data.saldoRestante) : "Cuota saldada";
      ctxFinal.fillStyle = data.saldoRestante > 0.01 ? PELIGRO : ACENTO;
      ctxFinal.font = `600 16px Georgia, serif`;
      ctxFinal.textAlign = "center";
      ctxFinal.fillText(saldoTexto, 300, y + 30);
      y += 50;
    }

    if (tipo === "venta" && (data.totalCuotas || 0) > 0) {
      const cuotas = data.totalCuotas || 1;
      for (let i = 1; i <= Math.min(cuotas, 6); i++) {
        ctxFinal.fillStyle = TINTA_2;
        ctxFinal.textAlign = "center";
        ctxFinal.fillText(`Cuota ${i} • Fecha: _____`, 300, y);
        y += 20;
      }
      if (cuotas > 6) {
        ctxFinal.fillStyle = TINTA_3;
        ctxFinal.fillText(`(+ ${cuotas - 6} cuotas más)`, 300, y + 10);
        y += 20;
      }
    }

    if (data.notas?.trim()) {
      ctxFinal.fillStyle = TINTA_2;
      ctxFinal.font = `400 13px ${familiaBase}`;
      ctxFinal.textAlign = "center";
      const lineas = envolver(ctxFinal, data.notas.trim(), ANCHO - 2 * MARGEN, familiaBase);
      for (const linea of lineas) {
        ctxFinal.fillText(linea, 300, y);
        y += 22;
      }
      y += 20;
    }

    ctxFinal.fillStyle = TINTA_2;
    ctxFinal.font = `400 11px ${familiaBase}`;
    ctxFinal.textAlign = "center";
    ctxFinal.fillText("Gracias por tu negocio", 300, y);
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((resultado) => resolve(resultado), "image/png");
  });

  if (!blob) throw new Error("No pudimos generar la imagen del comprobante.");
  return blob;
}

/** Texto del comprobante para pegar o compartir sin imagen. */
export function mensajeReciboTexto(data: ReciboData, tipo: "pago" | "venta" = "pago"): string {
  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  const nombre = data.clienteNombre || "cliente";

  if (tipo === "pago") {
    return `¡Hola ${nombre}! Aquí tienes tu comprobante de pago de ${formatMoney(monto)}. ¡Gracias por tu pago! - Paula M control`;
  } else {
    const total = data.totalVenta ? formatMoney(data.totalVenta) : formatMoney(monto);
    return `¡Hola ${nombre}! Tu compra quedó registrada por ${total}. ¡Gracias por tu negocio! - Paula M control`;
  }
}

/**
 * Descarga el comprobante como PNG con nombre fechado.
 */
export async function descargarRecibo(
  blob: Blob,
  comprobanteId: string,
  tipo: "pago" | "venta" = "pago",
): Promise<void> {
  const url = URL.createObjectURL(blob);
  const titulo = tipo === "pago" ? "recibo" : "comprobante-venta";
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `${titulo}_${comprobanteId.slice(0, 8)}_${todayISO()}.png`;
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
  tipo: "pago" | "venta" = "pago",
): Promise<"compartido" | "whatsapp" | "cancelado"> {
  const mensaje = mensajeReciboTexto(data, tipo);
  const telefono = whatsappPhone(data.clienteTelefono);

  if (blobImage && typeof navigator !== "undefined" && navigator.canShare) {
    const archivo = new File(
      [blobImage],
      `comprobante_${data.comprobanteId.slice(0, 8)}.png`,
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
          title: tipo === "pago" ? "Comprobante de pago" : "Comprobante de venta",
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