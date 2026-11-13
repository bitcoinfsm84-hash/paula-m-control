import { formatDateTime, formatMoney, formatPhone, todayISO, whatsappPhone } from "@/lib/format";

/**
 * Comprobantes premium minimalista usando html2canvas sobre HTML real.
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

/* Colores EXACTOS */
const FONDO_EXTERIOR = "#FAF5EF";
const FONDO_TARJETA = "#FFFFFF";
const TEXTO_PRINCIPAL = "#2D221E";
const ACENTO_DORADO = "#B8956A";
const SEPARADOR = "#E8E2DA";

const ANCHO = 600;
const ESCALA = 3; // 3x para nitidez WhatsApp

/** Fuentes - usar sistema para evitar carga externa en canvas */
const FAMILIA_SERIF = "Georgia, 'Times New Roman', serif";
const FAMILIA_SANS = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

function fechaISO(fecha: string | Date): string {
  return fecha instanceof Date ? fecha.toISOString() : fecha;
}

/** Escapa HTML para prevenir inyección */
function escapeHtml(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/** Crea el HTML del comprobante como string */
function crearHTMLComprobante(data: ReciboData & { tipo: TipoComprobante }): string {
  const nombre = escapeHtml(data.clienteNombre || "Cliente");
  const producto = escapeHtml(data.producto || "");
  const metodoPago = escapeHtml(data.metodoPago.toUpperCase());
  const fecha = escapeHtml(formatDateTime(fechaISO(data.fechaPago)));
  const comprobanteId = escapeHtml(data.comprobanteId.slice(0, 12).toUpperCase());
  const negocio = escapeHtml(data.nombreNegocio || "Paula M control");
  const telefono = data.clienteTelefono ? escapeHtml(formatPhone(data.clienteTelefono)) : "";
  const montoFormateado = formatMoney(data.montoPagado);
  const totalVentaFormateado = formatMoney(data.totalVenta || 0);
  const saldoTexto = (data.saldoRestante ?? 0) > 0.01 
    ? formatMoney(data.saldoRestante ?? 0) 
    : "SIN SALDO";
  const saldoColor = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : "#22C55E";

  // Datos únicos - evitar duplicados
  const filas: Array<{ label: string; valor: string }> = [];
  
  if (data.tipo === "estado_de_cuenta" && data.totalVenta) {
    filas.push({ label: "TOTAL A PAGAR", valor: totalVentaFormateado });
  } else if ((data.tipo === "pago" || data.tipo === "venta_inicial" || data.tipo === "cta_cancelada") && data.montoPagado > 0) {
    filas.push({ label: "MONTO ABONADO", valor: montoFormateado });
  }

  filas.push({ label: "CLIENTE", valor: nombre });
  
  if (producto) filas.push({ label: "PRODUCTO/SERVICIO", valor: producto });
  
  if (data.tipo === "pago" && data.numeroCuota && data.totalCuotas) {
    filas.push({ label: "CUOTA", valor: `${data.numeroCuota} de ${data.totalCuotas}` });
  }
  
  filas.push({ label: "FECHA", valor: fecha });
  filas.push({ label: "MÉTODO", valor: metodoPago });
  filas.push({ label: "COMPROBANTE", valor: comprobanteId });

  // Próximas cuotas para estado de cuenta (máx 3, sin duplicados)
  if (data.tipo === "estado_de_cuenta" && data.cuotas && data.cuotas.length > 0) {
    const cuotasUnicas = new Set<string>();
    data.cuotas.slice(0, 3).forEach((c) => {
      const key = `${c.numero}-${c.monto}-${c.fecha_vencimiento}`;
      if (!cuotasUnicas.has(key)) {
        cuotasUnicas.add(key);
        filas.push({ 
          label: filas.some(f => f.label === "PRÓXIMAS CUOTAS") ? "" : "PRÓXIMAS CUOTAS", 
          valor: `Cuota ${c.numero}: ${formatMoney(c.monto)}${c.pagada ? " (pagada)" : ""}` 
        });
      }
    });
  }

  // Título según tipo
  let tituloTarjeta = "";
  if (data.tipo === "pago") tituloTarjeta = "MONTO ABONADO";
  else if (data.tipo === "estado_de_cuenta") tituloTarjeta = "Resumen de Deuda";
  else if (data.tipo === "cta_cancelada") tituloTarjeta = "Cuenta Cancelada";
  else tituloTarjeta = "TOTAL DE VENTA";

  // Construir filas HTML
  const filasHTML = filas.map(fila => `
    <div style="
      margin-bottom: 16px;
      display: block;
      text-align: left;
      width: 100%;
    ">
      ${fila.label ? `
        <div style="
          font-family: ${FAMILIA_SANS};
          font-size: 10px;
          color: ${ACENTO_DORADO};
          text-transform: uppercase;
          letter-spacing: 0.08em;
          margin-bottom: 4px;
          line-height: 1.2;
        ">${escapeHtml(fila.label)}</div>
      ` : ""}
      <div style="
        font-family: ${FAMILIA_SERIF};
        font-size: 16px;
        color: ${TEXTO_PRINCIPAL};
        line-height: 1.4;
      ">${escapeHtml(fila.valor)}</div>
    </div>
  `).join("");

  // Saldo solo para pagos
  const saldoHTML = data.tipo === "pago" && data.saldoRestante !== undefined ? `
    <div style="
      margin-top: 20px;
      padding-top: 16px;
      border-top: 1px solid ${SEPARADOR};
      text-align: center;
    ">
      <div style="
        font-family: ${FAMILIA_SERIF};
        font-size: 14px;
        font-weight: 600;
        color: ${saldoColor};
      ">SALDO: ${saldoTexto}</div>
    </div>
  ` : "";

  // Notas
  const notasHTML = data.notas?.trim() ? `
    <div style="
      margin-top: 16px;
      padding-top: 12px;
      border-top: 1px solid ${SEPARADOR};
      text-align: center;
      font-family: ${FAMILIA_SANS};
      font-size: 12px;
      color: #6B665F;
      line-height: 1.5;
    ">${escapeHtml(data.notas.trim())}</div>
  ` : "";

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        @font-face {
          font-family: 'Inter';
          src: local('Inter'), local('-apple-system'), local('BlinkMacSystemFont');
        }
      </style>
    </head>
    <body style="
      margin: 0;
      padding: 24px;
      background-color: ${FONDO_EXTERIOR};
      font-family: ${FAMILIA_SANS};
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    ">
      <div style="
        max-width: ${ANCHO}px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        align-items: center;
      ">
        <!-- Header: Logo PM + Saludo -->
        <div style="
          display: flex;
          flex-direction: column;
          align-items: center;
          margin-bottom: 20px;
          text-align: center;
        ">
          <!-- Círculo PM 56x56 -->
          <div style="
            width: 56px;
            height: 56px;
            border-radius: 50%;
            background: ${FONDO_TARJETA};
            border: 1px solid ${SEPARADOR};
            display: flex;
            align-items: center;
            justify-content: center;
            margin-bottom: 16px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.06);
          ">
            <span style="
              font-family: ${FAMILIA_SERIF};
              font-size: 14px;
              font-weight: 700;
              color: ${ACENTO_DORADO};
            ">PM</span>
          </div>
          
          <h1 style="
            font-family: ${FAMILIA_SERIF};
            font-size: 24px;
            font-weight: 700;
            color: ${TEXTO_PRINCIPAL};
            margin: 0 0 8px 0;
            line-height: 1.3;
          ">¡Hola ${nombre}!</h1>
          
          <p style="
            font-family: ${FAMILIA_SANS};
            font-size: 13px;
            color: #6B665F;
            margin: 0;
            line-height: 1.4;
          ">Tu comprobante está listo</p>
        </div>

        <!-- Tarjeta Blanca -->
        <div style="
          width: 100%;
          max-width: ${ANCHO}px;
          background: ${FONDO_TARJETA};
          border-radius: 16px;
          border: 1px solid ${SEPARADOR};
          box-shadow: 0 2px 8px rgba(0,0,0,0.06);
          padding: 24px;
        ">
          <!-- Título de la tarjeta -->
          <div style="
            font-family: ${FAMILIA_SERIF};
            font-size: 20px;
            font-weight: 700;
            color: ${TEXTO_PRINCIPAL};
            margin-bottom: 20px;
            line-height: 1.3;
          ">${tituloTarjeta}</div>

          <!-- Filas de datos -->
          <div style="width: 100%;">
            ${filasHTML}
          </div>

          ${saldoHTML}
          ${notasHTML}
        </div>

        <!-- Footer -->
        <div style="
          margin-top: 20px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          width: 100%;
          max-width: ${ANCHO}px;
          font-family: ${FAMILIA_SANS};
          font-size: 11px;
        ">
          <div style="color: ${TEXTO_PRINCIPAL}; font-weight: 500;">${negocio}</div>
          <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
            ${telefono ? `<span style="color: ${ACENTO_DORADO};">📱 ${telefono}</span>` : ""}
            <span style="color: #6B665F;">Creado con Paula M control</span>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * Genera la imagen PNG usando html2canvas sobre HTML real.
 * Esto garantiza layout correcto, wrapping, line-height, márgenes.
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

  // Crear contenedor temporal
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-9999px";
  container.style.top = "0";
  container.style.zIndex = "-1";
  container.style.pointerEvents = "none";
  container.innerHTML = crearHTMLComprobante(data);
  document.body.appendChild(container);

  // Elemento a capturar
  const element = container.firstElementChild as HTMLElement;
  if (!element) {
    document.body.removeChild(container);
    throw new Error("No se pudo crear el elemento del comprobante");
  }

  // Importar html2canvas dinámicamente
  const html2canvas = (await import("html2canvas")).default;

  try {
    const canvas = await html2canvas(element, {
      scale: ESCALA,
      useCORS: true,
      logging: false,
      backgroundColor: FONDO_EXTERIOR,
      width: ANCHO,
      // height se calcula automáticamente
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