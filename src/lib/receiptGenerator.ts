import { formatCurrency, formatDate } from "@/lib/utils";

export interface ReciboData {
  nombreNegocio?: string;
  clienteNombre: string;
  clienteTelefono?: string;
  numeroCuota: number;
  totalCuotas: number;
  montoPagado: number;
  fechaPago: string | Date;
  metodoPago: string;
  saldoRestante: number;
  comprobanteId: string;
}

/**
 * Genera una imagen PNG del recibo de pago usando HTML5 Canvas (100% offline)
 */
export async function generarImagenRecibo(data: ReciboData): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");

      if (!ctx) {
        throw new Error("No se pudo obtener el contexto del canvas.");
      }

      // Tamaño de alta resolución (800 x 1000 px)
      canvas.width = 800;
      canvas.height = 1000;

      // 1. Fondo blanco con bordes redondeados simulados
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 2. Cabecera verde esmeralda
      const headerGradient = ctx.createLinearGradient(0, 0, 800, 200);
      headerGradient.addColorStop(0, "#059669");
      headerGradient.addColorStop(1, "#0d9488");
      ctx.fillStyle = headerGradient;
      ctx.fillRect(0, 0, 800, 220);

      // 3. Título del negocio y recibo
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 32px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(data.nombreNegocio || "CrediControl", 400, 65);

      ctx.font = "20px sans-serif";
      ctx.fillStyle = "#d1fae5";
      ctx.fillText("COMPROBANTE DIGITAL DE PAGO", 400, 100);

      // 4. Círculo y check de aprobación
      ctx.beginPath();
      ctx.arc(400, 160, 42, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();

      // Checkmark verde
      ctx.strokeStyle = "#059669";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(382, 160);
      ctx.lineTo(396, 174);
      ctx.lineTo(422, 146);
      ctx.stroke();

      // 5. Monto principal destacado
      ctx.fillStyle = "#1e293b";
      ctx.font = "bold 56px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(formatCurrency(data.montoPagado), 400, 310);

      ctx.font = "18px sans-serif";
      ctx.fillStyle = "#10b981";
      ctx.fillText("✓ PAGO CONFIRMADO", 400, 345);

      // Línea divisoria punteada
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(80, 380);
      ctx.lineTo(720, 380);
      ctx.stroke();
      ctx.setLineDash([]); // reset

      // 6. Filas de información detallada
      const renderFila = (label: string, valor: string, y: number, isBold: boolean = false) => {
        ctx.textAlign = "left";
        ctx.font = "18px sans-serif";
        ctx.fillStyle = "#64748b";
        ctx.fillText(label, 80, y);

        ctx.textAlign = "right";
        ctx.font = isBold ? "bold 20px sans-serif" : "19px sans-serif";
        ctx.fillStyle = isBold ? "#0f172a" : "#334155";
        ctx.fillText(valor, 720, y);
      };

      let currentY = 430;
      renderFila("Clienta:", data.clienteNombre, currentY, true);
      
      currentY += 50;
      renderFila("Detalle de Cuota:", `Cuota ${data.numeroCuota} de ${data.totalCuotas}`, currentY);

      currentY += 50;
      const fecha = typeof data.fechaPago === "string" ? new Date(data.fechaPago) : data.fechaPago;
      const fechaTexto = new Intl.DateTimeFormat("es-AR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(fecha);
      renderFila("Fecha y Hora:", fechaTexto, currentY);

      currentY += 50;
      renderFila("Método de Pago:", data.metodoPago.toUpperCase(), currentY);

      currentY += 50;
      renderFila("Saldo Restante:", formatCurrency(data.saldoRestante), currentY, true);

      // Línea divisoria
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(80, 720);
      ctx.lineTo(720, 720);
      ctx.stroke();

      // 7. Pie de comprobante
      ctx.textAlign = "center";
      ctx.font = "bold 20px sans-serif";
      ctx.fillStyle = "#059669";
      ctx.fillText("¡Muchas gracias por su confianza y pago puntual!", 400, 780);

      ctx.font = "14px sans-serif";
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(`N° Transacción: ${data.comprobanteId.slice(0, 16)}`, 400, 830);
      ctx.fillText("Generado con CrediControl PWA Mobile", 400, 855);

      // Borde exterior elegante
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 796, 996);

      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Error al convertir canvas a blob."));
        }
      }, "image/png");
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Comparte el comprobante por WhatsApp mediante Web Share API o link directo
 */
export async function compartirReciboWhatsApp(data: ReciboData, blobImage?: Blob) {
  const mensajeTexto = `*COMPROBANTE DE PAGO - ${data.nombreNegocio || "CrediControl"}*\n\n` +
    `¡Hola ${data.clienteNombre}! Confirmamos tu pago de hoy:\n` +
    `• *Monto abonado:* ${formatCurrency(data.montoPagado)}\n` +
    `• *Cuota:* ${data.numeroCuota} de ${data.totalCuotas}\n` +
    `• *Método:* ${data.metodoPago}\n` +
    `• *Saldo restante:* ${formatCurrency(data.saldoRestante)}\n\n` +
    `¡Muchas gracias por tu pago puntual! ✨`;

  const cleanPhone = (data.clienteTelefono || "").replace(/[^0-9]/g, "");

  // Si el navegador soporta compartir archivos nativos (Android / iOS)
  if (blobImage && navigator.canShare) {
    const file = new File([blobImage], `recibo-${data.comprobanteId.slice(0, 8)}.png`, {
      type: "image/png",
    });

    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: "Comprobante de Pago",
          text: mensajeTexto,
          files: [file],
        });
        return;
      } catch (err) {
        // Si el usuario canceló el share modal, salimos sin error
        console.log("Compartir cancelado o no completado", err);
      }
    }
  }

  // Fallback directo a WhatsApp Web / App
  const encodedMsg = encodeURIComponent(mensajeTexto);
  const waUrl = cleanPhone 
    ? `https://wa.me/${cleanPhone}?text=${encodedMsg}`
    : `https://wa.me/?text=${encodedMsg}`;

  window.open(waUrl, "_blank");
}
