import { formatDateTime, formatMoney, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobante de pago en imagen — estética "Libreta".
 *
 * Dibujado a mano sobre canvas (sin librerías, 100% offline) y a 2x para que se
 * vea nítido al compartirlo por WhatsApp. Usa las mismas familias tipográficas
 * que la app (leyendo las variables CSS de next/font) y los colores del sistema
 * —un comprobante es un papel: papel cálido, tinta, un solo acento verde—.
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
  /** Saldo real de la venta después de este pago. */
  saldoRestante: number;
  comprobanteId: string;
  producto?: string;
  totalVenta?: number;
  saldoVentaTotal?: number;
  notas?: string;
}

/* Colores del sistema (globals.css). El canvas no resuelve variables CSS. */
const PAPEL = "#F4F1E9";
const SUPERFICIE = "#FCFAF5";
const TINTA = "#191712";
const TINTA_2 = "#57534A";
const TINTA_3 = "#857F72";
const LINEA = "#DDD6C7";
const ACENTO = "#0C5C46";
const ACENTO_SUAVE = "#E4EEE7";
const PELIGRO = "#9C2B20";

const ANCHO = 760;
const ALTO = 1040;
const MARGEN = 68;
const DERECHA = ANCHO - MARGEN;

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
  { align = "left" as CanvasTextAlign, color = TINTA_3, tamano = 10 } = {},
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
  ctx.fillStyle = ACENTO_SUAVE;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ACENTO;
  ctx.stroke();
  eyebrow(ctx, texto, 0, 3.5, { align: "center", color: ACENTO, tamano: 10 });
  ctx.restore();
}

function divisorPunteado(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.save();
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 5]);
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(DERECHA, y);
  ctx.stroke();
  ctx.restore();
}

function hairline(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.save();
  ctx.strokeStyle = LINEA;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGEN, y);
  ctx.lineTo(DERECHA, y);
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
  const escala = 2;
  canvas.width = ANCHO * escala;
  canvas.height = ALTO * escala;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No pudimos preparar el comprobante.");
  ctx.scale(escala, escala);
  ctx.textBaseline = "alphabetic";

  const display = familia("--font-display", 'Georgia, "Times New Roman", serif');
  const sans = familia("--font-sans", "system-ui, -apple-system, sans-serif");

  // Papel y tarjeta
  ctx.fillStyle = PAPEL;
  ctx.fillRect(0, 0, ANCHO, ALTO);
  rectRedondeado(ctx, 22, 22, ANCHO - 44, ALTO - 44, 18);
  ctx.fillStyle = SUPERFICIE;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = LINEA;
  ctx.stroke();

  // Cabecera: negocio
  const negocio = data.nombreNegocio?.trim() || "Paula M control";
  ajustarTexto(ctx, negocio, 420, 30, "600", display);
  ctx.fillStyle = TINTA;
  ctx.textAlign = "left";
  ctx.fillText(recortar(ctx, negocio, 420), MARGEN, 102);

  ctx.font = `600 11px ${sans}`;
  eyebrow(ctx, "COMPROBANTE DE PAGO", MARGEN, 130, {
    color: TINTA_3,
    tamano: 10,
  });

  // Cabecera: fecha del pago
  ctx.textAlign = "right";
  ctx.fillStyle = TINTA_2;
  ctx.font = `400 13px ${sans}`;
  ctx.fillText(formatDateTime(fechaISO(data.fechaPago)), DERECHA, 102);
  ctx.fillStyle = TINTA_3;
  ctx.font = `400 11px ${sans}`;
  ctx.fillText(`N° ${data.comprobanteId.slice(0, 12).toUpperCase()}`, DERECHA, 130);

  hairline(ctx, 156);

  // Héroe: monto abonado
  eyebrow(ctx, "MONTO ABONADO", MARGEN, 200, { color: TINTA_3, tamano: 10 });

  const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
  ctx.fillStyle = ACENTO;
  ctx.textAlign = "left";
  ajustarTexto(ctx, formatMoney(monto), 400, 58, "600", display);
  ctx.fillText(formatMoney(monto), MARGEN, 262);

  if (data.totalCuotas > 0) {
    ctx.textAlign = "right";
    ctx.fillStyle = TINTA_2;
    ctx.font = `400 13px ${sans}`;
    ctx.fillText(
      `Cuota ${data.numeroCuota} de ${data.totalCuotas}`,
      DERECHA,
      236,
    );
  }

  const saldo = Number.isFinite(data.saldoRestante) ? data.saldoRestante : 0;
  const hayDeudaTotal = data.saldoVentaTotal !== undefined;
  const deudaTotal = hayDeudaTotal
    ? Math.max(0, Number(data.saldoVentaTotal) || 0)
    : 0;
  const creditoSaldado = hayDeudaTotal && deudaTotal <= 0.01;

  // El sello nunca afirma más de lo que sabemos: solo dice "saldado" si nos
  // pasaron la deuda total del crédito y efectivamente es cero.
  sello(ctx, creditoSaldado ? "CRÉDITO SALDADO" : "PAGO REGISTRADO", 592, 196);

  divisorPunteado(ctx, 302);

  // Filas del comprobante
  let y = 348;
  const fila = (
    label: string,
    valor: string,
    { destacada = false }: { destacada?: boolean } = {},
  ) => {
    eyebrow(ctx, label, MARGEN, y, { color: TINTA_3, tamano: 9.5 });

    const tamano = destacada ? 20 : 14;
    const familiaValor = destacada ? display : sans;
    const color = destacada
      ? saldo > 0.01
        ? TINTA
        : ACENTO
      : TINTA;

    ctx.textAlign = "right";
    ctx.fillStyle = color;
    ctx.font = `${destacada ? "600" : "500"} ${tamano}px ${familiaValor}`;
    const valorAjustado = recortar(ctx, valor, DERECHA - MARGEN - 200);
    ctx.fillText(valorAjustado, DERECHA, y + (destacada ? 4 : 1));
    y += destacada ? 52 : 44;
  };

  fila("CLIENTE", data.clienteNombre);
  if (data.producto?.trim()) fila("PRODUCTO", data.producto.trim());
  if (data.totalVenta && data.totalVenta > 0) {
    fila("TOTAL DEL CRÉDITO", formatMoney(data.totalVenta));
  }
  fila("FECHA DEL PAGO", formatDateTime(fechaISO(data.fechaPago)));
  fila("MÉTODO DE PAGO", data.metodoPago.toUpperCase());

  if (!hayDeudaTotal) {
    fila(
      "SALDO DE ESTA CUOTA",
      saldo > 0.01 ? formatMoney(saldo) : "Cuota saldada",
      { destacada: true },
    );
  }

  if (hayDeudaTotal) {
    fila(
      "DEUDA DEL CRÉDITO",
      creditoSaldado ? "Sin deuda pendiente" : formatMoney(deudaTotal),
      { destacada: true },
    );
  }

  if (data.notas?.trim()) {
    ctx.font = `400 12px ${sans}`;
    ctx.fillStyle = TINTA_3;
    const lineas = envolver(ctx, data.notas.trim(), DERECHA - MARGEN).slice(0, 2);
    for (const linea of lineas) {
      ctx.textAlign = "left";
      ctx.fillText(linea, MARGEN, y + 6);
      y += 18;
    }
  }

  // Pie
  hairline(ctx, 862);

  ctx.textAlign = "center";
  ctx.fillStyle = TINTA;
  ctx.font = `600 19px ${display}`;
  ctx.fillText("Gracias por tu pago", ANCHO / 2, 908);

  ctx.fillStyle = TINTA_2;
  ctx.font = `400 12px ${sans}`;
  const pie = creditoSaldado
    ? "Tu crédito quedó saldado. ¡Hasta la próxima!"
    : hayDeudaTotal
      ? `Deuda restante del crédito: ${formatMoney(deudaTotal)}`
      : saldo > 0.01
        ? `Saldo de esta cuota: ${formatMoney(saldo)}`
        : "Pago registrado. ¡Gracias!";
  ctx.fillText(pie, ANCHO / 2, 934);

  ctx.fillStyle = TINTA_3;
  ctx.font = `400 10.5px ${sans}`;
  ctx.fillText(
    `Comprobante ${data.comprobanteId.slice(0, 16).toUpperCase()} · ${formatDateTime(
      fechaISO(data.fechaPago),
    )}`,
    ANCHO / 2,
    966,
  );

  ctx.font = `400 10px ${sans}`;
  ctx.fillText("Emitido con Paula M control", ANCHO / 2, 990);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((resultado) => resolve(resultado), "image/png");
  });

  if (!blob) throw new Error("No pudimos generar la imagen del comprobante.");
  return blob;
}

/** Texto del comprobante para pegar o compartir sin imagen. */
export function mensajeReciboTexto(data: ReciboData): string {
  const saldo = Number.isFinite(data.saldoRestante) ? data.saldoRestante : 0;
  const hayDeudaTotal = data.saldoVentaTotal !== undefined;
  const deudaTotal = hayDeudaTotal
    ? Math.max(0, Number(data.saldoVentaTotal) || 0)
    : 0;

  const saldoTexto = hayDeudaTotal
    ? deudaTotal <= 0.01
      ? "Deuda del crédito: sin deuda pendiente"
      : `Deuda del crédito: ${formatMoney(deudaTotal)}`
    : saldo > 0.01
      ? `Saldo de esta cuota: ${formatMoney(saldo)}`
      : "Esta cuota quedó paga";

  const lineas = [
    `*${data.nombreNegocio?.trim() || "Paula M control"}*`,
    "Comprobante de pago",
    "",
    `Hola ${data.clienteNombre}, registramos tu pago.`,
    "",
    `Monto abonado: ${formatMoney(data.montoPagado)}`,
    ...(data.totalCuotas > 0
      ? [`Cuota: ${data.numeroCuota} de ${data.totalCuotas}`]
      : []),
    `Método: ${data.metodoPago}`,
    `Fecha: ${formatDateTime(fechaISO(data.fechaPago))}`,
    saldoTexto,
    "",
    `Comprobante ${data.comprobanteId.slice(0, 12).toUpperCase()}`,
  ];

  return lineas.join("\n");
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
 * (Android/iOS) y, si no está disponible, cae a WhatsApp con el texto.
 */
export async function compartirReciboWhatsApp(
  data: ReciboData,
  blobImage?: Blob,
): Promise<ResultadoCompartir> {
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

  const url = telefono
    ? `https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`
    : `https://wa.me/?text=${encodeURIComponent(mensaje)}`;

  window.open(url, "_blank", "noopener,noreferrer");
  return "whatsapp";
}
