import { formatDateTime, formatMoney, formatPhone, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Generador de comprobantes limpio y robusto - VERSIÓN FINAL CORREGIDA.
 * HTML semántico + CSS clásico (block, margins, line-height) para html2canvas.
 * Sin flexbox row, sin absolute, sin gap.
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

/* Paleta GADU exacta */
const FONDO = "#FAF5EF";
const BLANCO = "#FFFFFF";
const TEXTO = "#2D221E";
const DORADO = "#B8956A";
const BORDE = "#E8E2DA";
const GRIS_CLARO = "#6B665F";

const ANCHO = 500;
const ESCALA = 3;

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

function fechaISO(fecha: string | Date): string {
  return fecha instanceof Date ? fecha.toISOString() : fecha;
}

function escapeHtml(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function deduplicarProductos(producto?: string): string {
  if (!producto) return "";
  const partes = producto.split(",").map(p => p.trim()).filter(Boolean);
  const unicos = Array.from(new Set(partes));
  return unicos.join(", ");
}

/** Construye el HTML completo del comprobante */
function crearHTML(data: ReciboData & { tipo: TipoComprobante }): string {
  const nombre = escapeHtml(data.clienteNombre || "Cliente");
  const telefono = data.clienteTelefono ? escapeHtml(formatPhone(data.clienteTelefono)) : "";
  const negocio = escapeHtml(data.nombreNegocio || "Paula M control");
  const comprobanteId = escapeHtml(data.comprobanteId.slice(0, 12).toUpperCase());
  const fecha = escapeHtml(formatDateTime(fechaISO(data.fechaPago)));
  const metodo = escapeHtml(data.metodoPago.toUpperCase());
  const producto = escapeHtml(deduplicarProductos(data.producto));
  const monto = formatMoney(data.montoPagado);
  const totalVenta = formatMoney(data.totalVenta || 0);
  const saldo = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
  const saldoColor = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : "#22C55E";

  // Determinar título y monto principal según tipo
  let tituloTarjeta = "";
  let montoPrincipal = "";
  let labelMonto = "";

  if (data.tipo === "pago") {
    tituloTarjeta = "Pago Recibido";
    labelMonto = "MONTO ABONADO";
    montoPrincipal = monto;
  } else if (data.tipo === "estado_de_cuenta") {
    tituloTarjeta = "Estado de Cuenta";
    labelMonto = "TOTAL DEUDA";
    montoPrincipal = totalVenta;
  } else if (data.tipo === "cta_cancelada") {
    tituloTarjeta = "Cuenta Cancelada";
    labelMonto = "TOTAL";
    montoPrincipal = totalVenta;
  } else {
    tituloTarjeta = "Venta Registrada";
    labelMonto = "TOTAL VENTA";
    montoPrincipal = totalVenta;
  }

  // Bloques de datos (cada uno en su div block con margin-bottom)
  const bloques: Array<{ label: string; value: string }> = [];

  // Monto principal siempre primero
  bloques.push({ label: labelMonto, value: montoPrincipal });

  // Cliente
  bloques.push({ label: "CLIENTE", value: nombre });

  // Detalle/Productos
  if (producto) {
    bloques.push({ label: "DETALLE", value: producto });
  }

  // Cuota (solo para pagos)
  if (data.tipo === "pago" && data.numeroCuota && data.totalCuotas) {
    bloques.push({ label: "CUOTA", value: `${data.numeroCuota} de ${data.totalCuotas}` });
  }

  // Fecha
  bloques.push({ label: "FECHA", value: fecha });

  // Método
  bloques.push({ label: "MÉTODO", value: metodo });

  // Comprobante
  bloques.push({ label: "COMPROBANTE", value: comprobanteId });

  // Próximas cuotas para estado de cuenta
  if (data.tipo === "estado_de_cuenta" && data.cuotas && data.cuotas.length > 0) {
    const vistas = new Set<string>();
    data.cuotas.slice(0, 3).forEach((c) => {
      const key = `${c.numero}-${c.monto}`;
      if (!vistas.has(key)) {
        vistas.add(key);
        bloques.push({
          label: vistas.size === 1 ? "PRÓXIMAS CUOTAS" : "",
          value: `Cuota ${c.numero}: ${formatMoney(c.monto)}${c.pagada ? " (pagada)" : ""}`
        });
      }
    });
  }

  // Render de bloques - SIN FLEX, SOLO BLOCK + MARGIN
  const bloquesHTML = bloques.map(b => `
    <div style="
      display: block;
      width: 100%;
      margin-bottom: 20px;
      text-align: left;
    ">
      ${b.label ? `
        <div style="
          font-family: ${SANS};
          font-size: 10px;
          font-weight: 600;
          color: ${DORADO};
          text-transform: uppercase;
          letter-spacing: 0.08em;
          line-height: 1.2;
          margin-bottom: 6px;
        ">${escapeHtml(b.label)}</div>
      ` : ""}
      <div style="
        font-family: ${SERIF};
        font-size: 16px;
        color: ${TEXTO};
        line-height: 1.4;
      ">${escapeHtml(b.value)}</div>
    </div>
  `).join("");

  // Saldo (solo pagos)
  const saldoHTML = data.tipo === "pago" && data.saldoRestante !== undefined ? `
    <div style="
      display: block;
      width: 100%;
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid ${BORDE};
      text-align: center;
    ">
      <div style="
        font-family: ${SERIF};
        font-size: 14px;
        font-weight: 600;
        color: ${saldoColor};
        line-height: 1.4;
      ">SALDO: ${saldo}</div>
    </div>
  ` : "";

  // Notas
  const notasHTML = data.notas?.trim() ? `
    <div style="
      display: block;
      width: 100%;
      margin-top: 16px;
      padding-top: 12px;
      border-top: 1px solid ${BORDE};
      text-align: center;
    ">
      <div style="
        font-family: ${SANS};
        font-size: 12px;
        color: ${GRIS_CLARO};
        line-height: 1.5;
      ">${escapeHtml(data.notas.trim())}</div>
    </div>
  ` : "";

  // Footer - CENTRADO, SIN EMOJI, JUSTIFY-CONTENT: SPACE-BETWEEN
  const footerHTML = `
    <div style="
      display: flex;
      flex-direction: row;
      justify-content: space-between;
      align-items: flex-start;
      width: 100%;
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid ${BORDE};
      font-family: ${SANS};
      font-size: 11px;
      color: ${GRIS_CLARO};
      line-height: 1.6;
    ">
      <div style="font-weight: 500; color: ${TEXTO}; text-align: left;">${negocio}</div>
      <div style="text-align: right;">
        ${telefono ? `<div style="color: ${DORADO}; margin-bottom: 4px;">${telefono}</div>` : ""}
        <div style="margin-top: 8px;">Creado con Paula M control</div>
      </div>
    </div>
  `;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
      </style>
    </head>
    <body style="
      margin: 0;
      padding: 40px;
      background-color: ${FONDO};
      font-family: ${SANS};
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    ">
      <div style="
        max-width: ${ANCHO}px;
        margin: 0 auto;
        display: block;
      ">
        <!-- HEADER: Círculo PM + Saludo -->
        <div style="
          display: block;
          text-align: center;
          margin-bottom: 20px;
        ">
          <!-- Círculo PM 56x56 -->
          <div style="
            width: 56px;
            height: 56px;
            border-radius: 50%;
            background: ${BLANCO};
            border: 1px solid ${BORDE};
            display: inline-flex;
            align-items: center;
            justify-content: center;
            margin: 0 auto 16px auto;
            box-shadow: 0 2px 8px rgba(0,0,0,0.05);
          ">
            <span style="
              font-family: ${SERIF};
              font-size: 14px;
              font-weight: 700;
              color: ${DORADO};
            ">PM</span>
          </div>

          <h1 style="
            font-family: ${SERIF};
            font-size: 24px;
            font-weight: 700;
            color: ${TEXTO};
            margin: 0 0 8px 0;
            line-height: 1.3;
          ">¡Hola ${nombre}!</h1>

          <p style="
            font-family: ${SANS};
            font-size: 13px;
            color: ${GRIS_CLARO};
            margin: 0;
            line-height: 1.4;
          ">Tu comprobante está listo</p>
        </div>

        <!-- TARJETA BLANCA -->
        <div style="
          background: ${BLANCO};
          border-radius: 16px;
          padding: 30px;
          box-shadow: 0 4px 12px rgba(0,0,0,0.05);
          border: 1px solid ${BORDE};
        ">
          <!-- Título de la tarjeta -->
          <div style="
            font-family: ${SERIF};
            font-size: 20px;
            font-weight: 700;
            color: ${TEXTO};
            margin-bottom: 24px;
            line-height: 1.3;
            text-align: left;
          ">${tituloTarjeta}</div>

          <!-- Bloques de datos -->
          <div style="width: 100%;">
            ${bloquesHTML}
          </div>

          ${saldoHTML}
          ${notasHTML}
        </div>

        <!-- FOOTER -->
        ${footerHTML}
      </div>
    </body>
    </html>
  `;
}

/**
 * Genera la imagen PNG usando html2canvas sobre HTML real.
 */
export async function generarImagenRecibo(data: ReciboData & { tipo: TipoComprobante }): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("El comprobante solo se puede generar en el navegador.");
  }

  // Esperar fuentes
  if (document.fonts) {
    try {
      await document.fonts.ready;
    } catch { /* fallback */ }
  }

  // Contenedor temporal fuera de pantalla
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-9999px";
  container.style.top = "0";
  container.style.zIndex = "-1";
  container.style.pointerEvents = "none";
  container.innerHTML = crearHTML(data);
  document.body.appendChild(container);

  const element = container.firstElementChild as HTMLElement;
  if (!element) {
    document.body.removeChild(container);
    throw new Error("No se pudo crear el elemento del comprobante");
  }

  const html2canvas = (await import("html2canvas")).default;

  try {
    const canvas = await html2canvas(element, {
      scale: ESCALA,
      useCORS: true,
      logging: false,
      backgroundColor: FONDO,
      width: ANCHO,
    } as any);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((resultado) => resolve(resultado), "image/png");
    });

    if (!blob) throw new Error("No se pudo generar el blob");
    return blob;
  } finally {
    document.body.removeChild(container);
  }
}

/** Texto plano para WhatsApp fallback */
export function mensajeReciboTexto(data: ReciboData & { tipo: TipoComprobante }): string {
  const nombre = data.clienteNombre || "cliente";

  if (data.tipo === "pago") {
    const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
    const estado = (data.saldoRestante ?? 0) > 0.01 ? "parcialmente pagado" : "pagado";
    return `¡Hola ${nombre}! Tu pago de ${formatMoney(monto)} ha sido ${estado}. Comprobante: ${data.comprobanteId.slice(0, 8)}. - Paula M control`;
  } else if (data.tipo === "estado_de_cuenta") {
    const total = data.totalVenta || 0;
    return `¡Hola ${nombre}! Te envío tu estado de cuenta con total de deuda de ${formatMoney(total)}. - Paula M control`;
  } else if (data.tipo === "cta_cancelada") {
    return `¡Hola ${nombre}! Tu cuenta ha sido cancelada. Total: ${formatMoney(data.totalVenta || 0)}. - Paula M control`;
  } else {
    const total = data.totalVenta || 0;
    return `¡Hola ${nombre}! Venta registrada por ${formatMoney(total)}. Comprobante: ${data.comprobanteId.slice(0, 8)}. - Paula M control`;
  }
}

/**
 * Descarga el comprobante como PNG.
 */
export async function descargarRecibo(blob: Blob, comprobanteId: string): Promise<void> {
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
 * Comparte el comprobante.
 */
export async function compartirReciboWhatsApp(
  data: ReciboData & { tipo: TipoComprobante },
  blobImage?: Blob,
): Promise<"compartido" | "whatsapp" | "cancelado"> {
  const mensaje = mensajeReciboTexto(data);
  const telefono = whatsappPhone(data.clienteTelefono);

  if (blobImage && typeof navigator !== "undefined" && navigator.canShare) {
    const archivo = new File([blobImage], `comprobante_${data.comprobanteId.slice(0, 8)}.png`, { type: "image/png" });

    let puedeCompartirArchivo = false;
    try {
      puedeCompartirArchivo = navigator.canShare({ files: [archivo] });
    } catch { puedeCompartirArchivo = false; }

    if (puedeCompartirArchivo) {
      try {
        await navigator.share({ title: "Comprobante", text: mensaje, files: [archivo] });
        return "compartido";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return "cancelado";
      }
    }
  }

  const url = telefono ? `https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}` : `https://wa.me/?text=${encodeURIComponent(mensaje)}`;
  window.open(url, "_blank", "noopener,noreferrer");
  return "whatsapp";
}