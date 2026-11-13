import { formatDateTime, formatMoney, formatPhone, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobantes premium minimalista estilo tarjeta elegante.
 * 
 * Paleta exacta:
 * - Fondo Exterior: #FAF5EF (Crema claro)
 * - Fondo Tarjeta: #FFFFFF (Blanco puro)
 * - Texto Principal: #2D221E (Marrón oscuro)
 * - Acento Dorado: #B8956A
 * - Separador: #E8E2DA
 */

export type TipoComprobante = "pago" | "estado_de_cuenta" | "venta_inicial" | "cta_cancelada";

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
  cuotas?: Array<{ numero: number; monto: number; fecha_vencimiento: string; pagada?: boolean }>;
}

/* Colores EXACTOS de la especificación */
const FONDO_EXTERIOR = "#FAF5EF"; // Crema claro
const FONDO_TARJETA = "#FFFFFF";   // Blanco puro
const TEXTO_PRINCIPAL = "#2D221E"; // Marrón oscuro
const ACENTO_DORADO = "#B8956A";   // Dorado
const SEPARADOR = "#E8E2DA";       // Sep sutil

const ANCHO = 600;
const ALTO = 800;
const MARGEN = 40;
const ESCALA = 3; // 3x para máxima nitidez en WhatsApp

/** Fuentes EXACTAS de la especificación */
const FAMILIA_SERIF = "'Cormorant Garamond', 'Playfair Display', serif";
const FAMILIA_SANS = "'Inter', 'Arial', sans-serif";

/** Parte un texto en líneas que entren en el ancho disponible. */
function envolver(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxAncho: number,
  font: string = `400 12px ${FAMILIA_SANS}`,
): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  ctx.font = font;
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
  data: ReciboData & { tipo: TipoComprobante },
): number {
  let alto = MARGEN * 2; // Superior

  // Header: saludo
  ctx.font = `400 14px ${FAMILIA_SANS}`;
  alto += 25;

  // Nombre del cliente
  ctx.font = `700 24px ${FAMILIA_SERIF}`;
  alto += 40;

  // Subtítulo
  ctx.font = `400 12px ${FAMILIA_SANS}`;
  alto += 18;

  // Tarjeta de datos (con borde)
  ctx.font = `500 11px ${FAMILIA_SANS}`;
  
  if (data.tipo === "pago") {
    // Monto abonado
    alto += 35;
    ctx.font = `700 32px ${FAMILIA_SERIF}`;
    alto += 50;
    ctx.font = `500 14px ${FAMILIA_SERIF}`;
    alto += 25;
  } else if (data.tipo === "estado_de_cuenta") {
    // Título "Resumen de Deuda"
    ctx.font = `700 24px ${FAMILIA_SERIF}`;
    alto += 35;
    ctx.font = `500 11px ${FAMILIA_SANS}`;
  } else if (data.tipo === "cta_cancelada") {
    // Título "Cuenta Cancelada"
    ctx.font = `700 24px ${FAMILIA_SERIF}`;
    alto += 35;
    ctx.font = `500 11px ${FAMILIA_SANS}`;
  } else {
    // Venta inicial - total
    ctx.font = `700 24px ${FAMILIA_SERIF}`;
    alto += 35;
    ctx.font = `500 11px ${FAMILIA_SANS}`;
  }

  // Tarjeta interna + padding interno
  alto += 20; // Borde superior
  ctx.font = `500 11px ${FAMILIA_SANS}`;
  
  // Datos en columnas verticales
  const datosARenderizar: Array<{ label: string; valor: string }> = [];
  
  // Total a pagar o monto
  if (data.tipo === "estado_de_cuenta") {
    if (data.totalVenta) datosARenderizar.push({ label: "TOTAL A PAGAR", valor: formatMoney(data.totalVenta) });
  } else if (data.tipo === "pago" || data.tipo === "venta_inicial" || data.tipo === "cta_cancelada") {
    if (data.montoPagado > 0) datosARenderizar.push({ label: "MONTO ABONADO", valor: formatMoney(data.montoPagado) });
  }
  
  if (data.clienteNombre) datosARenderizar.push({ label: "CLIENTE", valor: data.clienteNombre });
  if (data.producto?.trim()) datosARenderizar.push({ label: "PRODUCTO/SERVICIO", valor: data.producto.trim() });
  if (data.tipo === "pago" && data.numeroCuota && data.totalCuotas) {
    datosARenderizar.push({ label: "CUOTA", valor: `${data.numeroCuota} de ${data.totalCuotas}` });
  }
  if (data.fechaPago) datosARenderizar.push({ label: "FECHA", valor: formatDateTime(fechaISO(data.fechaPago)) });
  if (data.metodoPago) datosARenderizar.push({ label: "MÉTODO", valor: data.metodoPago.toUpperCase() });
  if (data.comprobanteId) datosARenderizar.push({ label: "COMPROBANTE", valor: data.comprobanteId.slice(0, 12).toUpperCase() });
  
  // Próximas cuotas para estado de cuenta
  if (data.tipo === "estado_de_cuenta" && data.cuotas && data.cuotas.length > 0) {
    data.cuotas.slice(0, 3).forEach((c, i) => {
      datosARenderizar.push({ 
        label: i === 0 ? "PRÓXIMAS CUOTAS" : "", 
        valor: `Cuota ${c.numero}: ${formatMoney(c.monto)}${c.pagada ? " (pagada)" : ""}` 
      });
    });
  }
  
  datosARenderizar.forEach(() => alto += 20);

  // Saldo restante (pagos)
  if (data.tipo === "pago" && data.saldoRestante !== undefined) {
    const saldoTexto = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
    ctx.fillStyle = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : "#22C55E";
    ctx.font = `600 14px ${FAMILIA_SERIF}`;
    alto += 25;
  }

  // Notas (si hay)
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN);
    alto += lineas.length * 16 + 12;
  }

  // Borde inferior de tarjeta
  alto += 20;

  // Pie
  ctx.font = `400 11px ${FAMILIA_SANS}`;
  alto += 15;

  return alto + MARGEN * 2;
}

/**
 * Genera la imagen PNG del comprobante estilo tarjeta premium minimalista.
 */
export async function generarImagenRecibo(data: ReciboData & { tipo: TipoComprobante }): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("El comprobante solo se puede generar en el navegador.");
  }

  // Esperamos las fuentes
  if (document.fonts) {
    try {
      await document.fonts.ready;
    } catch {
      /* fallback */
    }
  }

  // Crear canvas con altura calculada
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No pudimos preparar el comprobante.");

  const alto = calcularAlto(ctx, data);
  canvas.width = ANCHO * ESCALA;
  canvas.height = alto * ESCALA;
  ctx.scale(ESCALA, ESCALA);

  // ====== ESTILOS EXACTOS DE LA ESPECIFICACIÓN ======
  
  // Fondo exterior (crema claro)
  ctx.fillStyle = FONDO_EXTERIOR;
  ctx.fillRect(0, 0, ANCHO, alto);
  
  // Tarjeta (blanco puro con bordes redondeados)
  const tarjetaX = MARGEN;
  const tarjetaY = MARGEN + 80; // Después del header
  const tarjetaW = ANCHO - 2 * MARGEN;
  const tarjetaH = alto - 2 * MARGEN - tarjetaY + MARGEN;

  // ====== RENDER ======
  let y = MARGEN + 8;
  let x = MARGEN;
  const anchoContenido = ANCHO - 2 * MARGEN;

  // ====== HEADER PREMIUM ======
  // Logo PM en círculo (56x56px)
  ctx.beginPath();
  ctx.arc(x + ANCHO / 2 - 28, y + 28, 28, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = FONDO_TARJETA;
  ctx.lineWidth = 1;
  ctx.stroke();
  
  // Texto PM en el círculo
  ctx.fillStyle = ACENTO_DORADO;
  ctx.textAlign = "center";
  ctx.font = `700 12px ${FAMILIA_SERIF}`;
  ctx.fillText("PM", x + ANCHO / 2 - 14, y + 35);

  // Saludo
  y += 60;
  ctx.fillStyle = TEXTO_PRINCIPAL;
  ctx.textAlign = "center";
  ctx.font = `700 24px ${FAMILIA_SERIF}`;
  ctx.fillText(`¡Hola ${data.clienteNombre}!`, ANCHO / 2, y + 15);

  // Subtítulo
  ctx.font = `400 12px ${FAMILIA_SANS}`;
  ctx.fillStyle = "#6B665F";
  ctx.fillText("Tu comprobante está listo", ANCHO / 2, y + 40);

  y += 60;

  // ====== TARJETA DE DATOS ======
  // Tarjeta con bordes redondeados
  ctx.save();
  ctx.translate(tarjetaX, tarjetaY);
  ctx.beginPath();
  ctx.roundRect(0, 0, tarjetaW, tarjetaH, 16);
  ctx.fillStyle = FONDO_TARJETA;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = SEPARADOR;
  ctx.stroke();
  ctx.restore();

  // Contenido de la tarjeta
  let cardContentY = tarjetaY + 25;
  
  ctx.fillStyle = TEXTO_PRINCIPAL;
  ctx.textAlign = "left";
  ctx.font = `700 24px ${FAMILIA_SERIF}`;
  
  // Título según tipo
  if (data.tipo === "pago") {
    ctx.fillText("MONTO ABONADO", x + MARGEN, cardContentY + 10);
    ctx.font = `700 32px ${FAMILIA_SERIF}`;
    ctx.fillText(formatMoney(data.montoPagado), x + MARGEN, cardContentY + 35);
    cardContentY += 75;
  } else if (data.tipo === "estado_de_cuenta") {
    ctx.font = `700 24px ${FAMILIA_SERIF}`;
    ctx.fillText("Resumen de Deuda", x + MARGEN, cardContentY + 10);
    cardContentY += 45;
  } else if (data.tipo === "cta_cancelada") {
    ctx.font = `700 24px ${FAMILIA_SERIF}`;
    ctx.fillText("Cuenta Cancelada", x + MARGEN, cardContentY + 10);
    cardContentY += 45;
  } else {
    ctx.font = `700 24px ${FAMILIA_SERIF}`;
    ctx.fillText("TOTAL DE VENTA", x + MARGEN, cardContentY + 10);
    ctx.font = `700 32px ${FAMILIA_SERIF}`;
    ctx.fillText(formatMoney(data.totalVenta || 0), x + MARGEN, cardContentY + 35);
    cardContentY += 75;
  }

  // Datos en columnas verticales
  ctx.fillStyle = "#6B665F";
  ctx.font = `500 11px ${FAMILIA_SANS}`;
  ctx.textAlign = "left";
  
  const datosARenderizar: Array<{ label: string; valor: string }> = [];
  
  // Total a pagar o monto
  if (data.tipo === "estado_de_cuenta") {
    if (data.totalVenta) datosARenderizar.push({ label: "TOTAL A PAGAR", valor: formatMoney(data.totalVenta) });
  } else if (data.tipo === "pago" || data.tipo === "venta_inicial" || data.tipo === "cta_cancelada") {
    if (data.montoPagado > 0) datosARenderizar.push({ label: "MONTO ABONADO", valor: formatMoney(data.montoPagado) });
  }
  
  if (data.clienteNombre) datosARenderizar.push({ label: "CLIENTE", valor: data.clienteNombre });
  if (data.producto?.trim()) datosARenderizar.push({ label: "PRODUCTO/SERVICIO", valor: data.producto.trim() });
  if (data.tipo === "pago" && data.numeroCuota && data.totalCuotas) {
    datosARenderizar.push({ label: "CUOTA", valor: `${data.numeroCuota} de ${data.totalCuotas}` });
  }
  if (data.fechaPago) datosARenderizar.push({ label: "FECHA", valor: formatDateTime(fechaISO(data.fechaPago)) });
  if (data.metodoPago) datosARenderizar.push({ label: "MÉTODO", valor: data.metodoPago.toUpperCase() });
  if (data.comprobanteId) datosARenderizar.push({ label: "COMPROBANTE", valor: data.comprobanteId.slice(0, 12).toUpperCase() });
  
  // Próximas cuotas para estado de cuenta
  if (data.tipo === "estado_de_cuenta" && data.cuotas && data.cuotas.length > 0) {
    data.cuotas.slice(0, 3).forEach((c, i) => {
      datosARenderizar.push({ 
        label: i === 0 ? "PRÓXIMAS CUOTAS" : "", 
        valor: `Cuota ${c.numero}: ${formatMoney(c.monto)}${c.pagada ? " (pagada)" : ""}` 
      });
    });
  }
  
  let currentY = cardContentY;
  datosARenderizar.forEach((item, index) => {
    if (item.label) {
      ctx.fillStyle = ACENTO_DORADO;
      ctx.font = `500 11px ${FAMILIA_SANS}`;
      ctx.fillText(item.label, x + MARGEN, currentY + 10);
    }
    if (item.valor) {
      ctx.fillStyle = TEXTO_PRINCIPAL;
      ctx.font = `500 16px ${FAMILIA_SERIF}`;
      ctx.fillText(item.valor, x + MARGEN, currentY + 28);
    }
    currentY += 20;
  });

  // Saldo restante (pagos)
  if (data.tipo === "pago" && data.saldoRestante !== undefined) {
    currentY += 15;
    const saldoTexto = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
    ctx.fillStyle = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : "#22C55E";
    ctx.font = `600 14px ${FAMILIA_SERIF}`;
    ctx.textAlign = "center";
    ctx.fillText(`SALDO: ${saldoTexto}`, ANCHO / 2, currentY + 20);
    currentY += 25;
  }

  // Notas (si hay)
  if (data.notas?.trim()) {
    const lineas = envolver(ctx, data.notas.trim(), ANCHO - 2 * MARGEN, `400 11px ${FAMILIA_SANS}`);
    ctx.fillStyle = "#6B665F";
    ctx.textAlign = "center";
    for (const linea of lineas) {
      ctx.fillText(linea, ANCHO / 2, currentY);
      currentY += 14;
    }
    currentY += 10;
  }

  // Borde inferior de tarjeta
  ctx.strokeStyle = SEPARADOR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tarjetaX, currentY);
  ctx.lineTo(tarjetaX + tarjetaW, currentY);
  ctx.stroke();

  // Footer
  const footerY = currentY + 30;
  
  ctx.fillStyle = TEXTO_PRINCIPAL;
  ctx.textAlign = "center";
  ctx.font = `500 12px ${FAMILIA_SANS}`;
  ctx.fillText(data.nombreNegocio || "Paula M control", ANCHO / 2, footerY + 10);
  
  if (data.clienteTelefono) {
    ctx.font = `400 11px ${FAMILIA_SANS}`;
    ctx.fillStyle = ACENTO_DORADO;
    ctx.fillText(`📱 ${formatPhone(data.clienteTelefono)}`, ANCHO / 2, footerY + 30);
  }
  
  ctx.font = `400 11px ${FAMILIA_SANS}`;
  ctx.fillStyle = "#6B665F";
  ctx.fillText("Creado con Paula M control", ANCHO / 2, footerY + 55);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((resultado) => resolve(resultado), "image/png");
  });

  if (!blob) throw new Error("No pudimos generar la imagen del comprobante.");
  return blob;
}

/** Texto del comprobante para pegar o compartir sin imagen. */
export function mensajeReciboTexto(data: ReciboData & { tipo: TipoComprobante }): string {
  const nombre = data.clienteNombre || "cliente";

  if (data.tipo === "pago") {
    const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
    const estado = (data.saldoRestante ?? 0) > 0.01 ? "parcialmente pagado" : "pagado";
    return `¡Hola ${nombre}! Tu pago de ${formatMoney(monto)} ha sido ${estado}. Comprobante: ${data.comprobanteId.slice(0, 8)}. - Paula M control`;
  } else if (data.tipo === "estado_de_cuenta") {
    const total = data.totalVenta || 0;
    return `¡Hola ${nombre}! Te envío tu estado de cuenta con total a pagar de ${formatMoney(total)}. Compra(s): ${data.producto}. - Paula M control`;
  } else if (data.tipo === "cta_cancelada") {
    return `¡Hola ${nombre}! Tu cuenta ha sido cancelada. Total: ${formatMoney(data.totalVenta || 0)}. - Paula M control`;
  } else {
    const total = data.totalVenta || 0;
    return `¡Hola ${nombre}! Venta registrada por ${formatMoney(total)}. Comprobante: ${data.comprobanteId.slice(0, 8)}. - Paula M control`;
  }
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
  enlace.download = `comprobante_${comprobanteId.slice(0, 8)}_${todayISO()}.png`;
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
  data: ReciboData & { tipo: TipoComprobante },
  blobImage?: Blob,
): Promise<"compartido" | "whatsapp" | "cancelado"> {
  const mensaje = mensajeReciboTexto(data);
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
          title: "Comprobante de pago",
          text: mensaje,
          files: [archivo],
        });
        return "compartido";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return "cancelado";
        }
      }
    }
  }

  // Fallback a WhatsApp
  const url = telefono
    ? `https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`
    : `https://wa.me/?text=${encodeURIComponent(mensaje)}`;

  window.open(url, "_blank", "noopener,noreferrer");
  return "whatsapp";
}