import {
  formatDateShort,
  formatDateTime,
  formatMoney,
  formatPhone,
  todayISO,
  whatsappPhone,
} from "@/lib/format";

/**
 * Generador de comprobantes (boletas) premium.
 *
 * IMPORTANTE (fix de generación de imágenes):
 * `crearHTML` devuelve SOLO el fragmento visible (el <div> raíz del ticket),
 * nunca un documento HTML completo. Si se inyecta `<!DOCTYPE html><html><head>…`
 * dentro de un contenedor, el navegador deja <meta>/<style> como hermanos y
 * `firstElementChild` termina siendo un <meta> invisible: html2canvas captura
 * un nodo de 0×0 px y la imagen sale vacía. Por eso ahora capturamos el div
 * por id, nunca `firstElementChild`.
 */

export type TipoComprobante =
  | "pago"
  | "estado_de_cuenta"
  | "venta_inicial"
  | "cta_cancelada"
  | "catalogo"
  | "pagos";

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
  /** Datos del negocio/perfil que se imprimen en el comprobante. */
  negocioTelefono?: string | null;
  negocioEmail?: string | null;
  negocioDireccion?: string | null;
  /** Foto de perfil como data URL. */
  negocioFoto?: string | null;
  vendedorNombre?: string | null;
  cuotas?: Array<{
    numero: number;
    monto: number;
    fecha_vencimiento: string;
    pagada?: boolean;
    producto?: string;
  }>;
  /** Catálogo de productos disponibles. */
  productos?: Array<{ nombre: string; precio: number; stock?: number }>;
  /** Resumen de pagos realizados. */
  pagos?: Array<{
    fecha: string;
    monto: number;
    metodo?: string;
    cuota?: number;
    producto?: string;
  }>;
}

/* -------------------------------------------------------------------------- */
/* Temas del comprobante                                                       */
/* -------------------------------------------------------------------------- */

export type TemaRecibo = "elegante" | "noir" | "tinta";

export interface TemaReciboInfo {
  id: TemaRecibo;
  nombre: string;
  descripcion: string;
  fondo: string;
  tarjeta: string;
  borde: string;
  texto: string;
  textoSuave: string;
  acento: string;
  acentoSuave: string;
  sombra: string;
  radio: number;
  /** Serif para títulos/valores; en "tinta" es la misma sans. */
  fuenteTitulo: string;
}

const FUENTE_SERIF = "Georgia, 'Times New Roman', serif";
const FUENTE_SANS =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

export const TEMAS_RECIBO: readonly TemaReciboInfo[] = [
  {
    id: "elegante",
    nombre: "Elegante",
    descripcion: "Crema, blanco y dorado",
    fondo: "#FAF5EF",
    tarjeta: "#FFFFFF",
    borde: "#E8E2DA",
    texto: "#2D221E",
    textoSuave: "#6B665F",
    acento: "#B8956A",
    acentoSuave: "#F3EADF",
    sombra: "0 6px 20px rgba(45,34,30,0.07)",
    radio: 16,
    fuenteTitulo: FUENTE_SERIF,
  },
  {
    id: "noir",
    nombre: "Noir",
    descripcion: "Verde profundo y oro",
    fondo: "#16211C",
    tarjeta: "#1F2D27",
    borde: "#3A4F46",
    texto: "#F4F1EA",
    textoSuave: "#B9B3A6",
    acento: "#C2A77A",
    acentoSuave: "#2A3A33",
    sombra: "0 8px 28px rgba(0,0,0,0.35)",
    radio: 16,
    fuenteTitulo: FUENTE_SERIF,
  },
  {
    id: "tinta",
    nombre: "Tinta",
    descripcion: "Papel, verde y sans",
    fondo: "#F4F1E9",
    tarjeta: "#FFFFFF",
    borde: "#DDD6C7",
    texto: "#191712",
    textoSuave: "#57534A",
    acento: "#0C5C46",
    acentoSuave: "#E4EEE7",
    sombra: "0 6px 20px rgba(25,23,18,0.06)",
    radio: 12,
    fuenteTitulo: FUENTE_SANS,
  },
] as const;

export const TEMA_RECIBO_STORAGE_KEY = "pm-recibo-tema";
export const TEMA_RECIBO_DEFAULT: TemaRecibo = "elegante";

export function obtenerTemaRecibo(tema?: TemaRecibo | null): TemaReciboInfo {
  return TEMAS_RECIBO.find((t) => t.id === tema) ?? TEMAS_RECIBO[0];
}

/** Lee el último diseño elegido; tolera modo incógnito o storage bloqueado. */
export function leerTemaRecibo(): TemaRecibo {
  if (typeof window === "undefined") return TEMA_RECIBO_DEFAULT;
  try {
    const guardado = window.localStorage.getItem(TEMA_RECIBO_STORAGE_KEY);
    if (guardado && TEMAS_RECIBO.some((t) => t.id === guardado)) {
      return guardado as TemaRecibo;
    }
  } catch {
    /* localStorage no disponible */
  }
  return TEMA_RECIBO_DEFAULT;
}

/** Persiste el diseño elegido para los próximos comprobantes. */
export function guardarTemaRecibo(tema: TemaRecibo): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TEMA_RECIBO_STORAGE_KEY, tema);
  } catch {
    /* localStorage no disponible */
  }
}

const ANCHO = 500;
const ESCALA = 3;
const RECEIPT_ID = "pm-receipt";

/** id del nodo raíz que html2canvas debe capturar. */
export const RECEIPT_ELEMENT_ID = RECEIPT_ID;

function fechaISO(fecha: string | Date): string {
  return fecha instanceof Date ? fecha.toISOString() : fecha;
}

function escapeHtml(text: string): string {
  // Evita inyección y caracteres que rompen el layout del ticket.
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Quita acentos para nombres de archivo estables. */
function slug(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .toLowerCase();
}

function deduplicarProductos(producto?: string): string {
  if (!producto) return "";
  const partes = producto
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return Array.from(new Set(partes)).join(", ");
}

/** Construye SOLO el fragmento visible del comprobante (sin html/head/body). */
function crearHTML(
  data: ReciboData & { tipo: TipoComprobante },
  tema: TemaRecibo = TEMA_RECIBO_DEFAULT,
): string {
  const estilo = obtenerTemaRecibo(tema);
  const FONDO = estilo.fondo;
  const BLANCO = estilo.tarjeta;
  const TEXTO = estilo.texto;
  const DORADO = estilo.acento;
  const BORDE = estilo.borde;
  const GRIS_CLARO = estilo.textoSuave;
  const SERIF = estilo.fuenteTitulo;
  const SANS = FUENTE_SANS;

  const nombre = escapeHtml(data.clienteNombre || "Cliente");
  const negocio = escapeHtml(data.nombreNegocio || "Paula M control");
  const comprobanteId = escapeHtml(data.comprobanteId.slice(0, 12).toUpperCase());
  const fecha = escapeHtml(formatDateTime(fechaISO(data.fechaPago)));
  const metodo = escapeHtml((data.metodoPago || "EFECTIVO").toUpperCase());
  const producto = escapeHtml(deduplicarProductos(data.producto));
  const monto = formatMoney(data.montoPagado);
  const totalVenta = formatMoney(data.totalVenta ?? 0);
  const saldo = (data.saldoRestante ?? 0) > 0.01 ? formatMoney(data.saldoRestante ?? 0) : "SIN SALDO";
  const saldoColor = (data.saldoRestante ?? 0) > 0.01 ? "#DC2626" : "#22C55E";
  const negocioTelefono = data.negocioTelefono
    ? escapeHtml(formatPhone(data.negocioTelefono))
    : "";
  const negocioEmail = data.negocioEmail ? escapeHtml(data.negocioEmail) : "";
  const negocioDireccion = data.negocioDireccion ? escapeHtml(data.negocioDireccion) : "";
  const vendedor = data.vendedorNombre ? escapeHtml(data.vendedorNombre) : "";
  // Solo data URLs o URLs http(s); si viene basura, se usa el monograma PM.
  const fotoPerfil =
    data.negocioFoto && /^(data:image\/|https?:\/\/)/i.test(data.negocioFoto)
      ? escapeHtml(data.negocioFoto)
      : "";

  // Título y monto principal según tipo de comprobante.
  let tituloTarjeta: string;
  let labelMonto: string;
  let montoPrincipal: string;

  switch (data.tipo) {
    case "pago":
      tituloTarjeta = "Pago Recibido";
      labelMonto = "MONTO ABONADO";
      montoPrincipal = monto;
      break;
    case "estado_de_cuenta":
      tituloTarjeta = "Estado de Cuenta";
      labelMonto = "TOTAL DEUDA";
      montoPrincipal = totalVenta;
      break;
    case "cta_cancelada":
      tituloTarjeta = "Cuenta Cancelada";
      labelMonto = "TOTAL";
      montoPrincipal = totalVenta;
      break;
    case "catalogo":
      tituloTarjeta = "Catálogo disponible";
      labelMonto = "PRODUCTOS";
      montoPrincipal = String(data.productos?.length ?? 0);
      break;
    case "pagos":
      tituloTarjeta = "Pagos realizados";
      labelMonto = "TOTAL COBRADO";
      montoPrincipal = formatMoney(
        (data.pagos ?? []).reduce((suma, pago) => suma + pago.monto, 0),
      );
      break;
    default:
      tituloTarjeta = "Venta Registrada";
      labelMonto = "TOTAL VENTA";
      montoPrincipal = totalVenta;
  }

  const bloques: Array<{ label: string; value: string }> = [];

  bloques.push({ label: labelMonto, value: montoPrincipal });

  if (data.tipo === "catalogo") {
    const productos = data.productos ?? [];
    productos.slice(0, 14).forEach((item) => {
      bloques.push({
        label: "",
        value: `${item.nombre} — ${formatMoney(item.precio)}${
          item.stock !== undefined ? ` · ${item.stock} disp.` : ""
        }`,
      });
    });
    if (productos.length > 14) {
      bloques.push({ label: "", value: `+ ${productos.length - 14} productos más` });
    }
    bloques.push({ label: "ACTUALIZADO", value: fecha });
    bloques.push({ label: "COMPROBANTE", value: comprobanteId });
  } else if (data.tipo === "pagos") {
    bloques.push({ label: "CLIENTE", value: nombre });
    const pagos = data.pagos ?? [];
    pagos.slice(0, 12).forEach((pago) => {
      bloques.push({
        label: "",
        value: `${formatDateShort(pago.fecha)} · ${formatMoney(pago.monto)}${
          pago.metodo ? ` · ${pago.metodo}` : ""
        }${pago.cuota ? ` · cuota ${pago.cuota}` : ""}`,
      });
    });
    if (pagos.length > 12) {
      bloques.push({ label: "", value: `+ ${pagos.length - 12} pagos más` });
    }
    bloques.push({ label: "COMPROBANTE", value: comprobanteId });
  } else {
    bloques.push({ label: "CLIENTE", value: nombre });

    if (producto) bloques.push({ label: "DETALLE", value: producto });

    if (data.tipo === "pago" && data.numeroCuota && data.totalCuotas) {
      bloques.push({ label: "CUOTA", value: `${data.numeroCuota} de ${data.totalCuotas}` });
    }

    bloques.push({ label: "FECHA", value: fecha });

    // El método solo tiene sentido en un pago; en el resto es la condición.
    if (data.tipo === "pago") {
      bloques.push({ label: "MÉTODO", value: metodo });
    } else if (data.tipo === "venta_inicial" || data.tipo === "cta_cancelada") {
      bloques.push({ label: "CONDICIÓN", value: metodo });
    }

    bloques.push({ label: "COMPROBANTE", value: comprobanteId });
  }

  if (data.tipo === "estado_de_cuenta" && data.cuotas?.length) {
    const vistas = new Set<string>();
    data.cuotas.slice(0, 4).forEach((c) => {
      const key = `${c.numero}-${c.monto}`;
      if (vistas.has(key)) return;
      vistas.add(key);
      bloques.push({
        label: vistas.size === 1 ? "PRÓXIMAS CUOTAS" : "",
        value: `Cuota ${c.numero}: ${formatMoney(c.monto)} · ${formatDateShort(c.fecha_vencimiento)}${
          c.pagada ? " (pagada)" : ""
        }${c.producto ? ` · ${c.producto}` : ""}`,
      });
    });
  }

  // Cronograma del plan de cuotas en la boleta inicial.
  if (data.tipo === "venta_inicial" && data.cuotas?.length) {
    const vistas = new Set<string>();
    data.cuotas.slice(0, 8).forEach((c) => {
      const key = `${c.numero}-${c.monto}`;
      if (vistas.has(key)) return;
      vistas.add(key);
      bloques.push({
        label: vistas.size === 1 ? "CRONOGRAMA" : "",
        value: `Cuota ${c.numero}: ${formatMoney(c.monto)} · ${formatDateShort(c.fecha_vencimiento)}`,
      });
    });
  }

  const bloquesHTML = bloques
    .map(
      (b) => `
      <div style="display:block;width:100%;margin-bottom:18px;text-align:left;">
        ${
          b.label
            ? `<div style="font-family:${SANS};font-size:10px;font-weight:600;color:${DORADO};text-transform:uppercase;letter-spacing:0.08em;line-height:1.2;margin-bottom:6px;">${escapeHtml(
                b.label
              )}</div>`
            : ""
        }
        <div style="font-family:${SERIF};font-size:16px;color:${TEXTO};line-height:1.4;word-break:break-word;">${escapeHtml(
          b.value
        )}</div>
      </div>`
    )
    .join("");

  const saldoHTML =
    data.tipo === "pago" && data.saldoRestante !== undefined
      ? `
      <div style="display:block;width:100%;margin-top:22px;padding-top:16px;border-top:1px solid ${BORDE};text-align:center;">
        <div style="font-family:${SERIF};font-size:14px;font-weight:600;color:${saldoColor};line-height:1.4;">SALDO: ${saldo}</div>
      </div>`
      : "";

  const notasHTML = data.notas?.trim()
    ? `
      <div style="display:block;width:100%;margin-top:16px;padding-top:12px;border-top:1px solid ${BORDE};text-align:center;">
        <div style="font-family:${SANS};font-size:12px;color:${GRIS_CLARO};line-height:1.5;">${escapeHtml(
          data.notas.trim()
        )}</div>
      </div>`
    : "";

  const footerHTML = `
    <div style="display:flex;flex-direction:row;justify-content:space-between;align-items:flex-start;width:100%;margin-top:24px;padding-top:16px;border-top:1px solid ${BORDE};font-family:${SANS};font-size:11px;color:${GRIS_CLARO};line-height:1.6;">
      <div style="text-align:left;">
        <div style="font-weight:600;color:${TEXTO};">${negocio}</div>
        ${vendedor ? `<div style="color:${TEXTO};">${vendedor}</div>` : ""}
      </div>
      <div style="text-align:right;">
        ${negocioTelefono ? `<div style="color:${DORADO};margin-bottom:2px;">${negocioTelefono}</div>` : ""}
        ${negocioEmail ? `<div>${negocioEmail}</div>` : ""}
        ${negocioDireccion ? `<div>${negocioDireccion}</div>` : ""}
        <div style="margin-top:8px;font-size:10px;color:${GRIS_CLARO};opacity:0.75;letter-spacing:0.04em;">Creado por @Jacinto.cards</div>
      </div>
    </div>`;

  const saludo =
    data.tipo === "catalogo"
      ? "Catálogo disponible"
      : data.tipo === "pagos"
        ? "Pagos realizados"
        : `¡Hola ${nombre}!`;
  const subtitulo =
    data.tipo === "catalogo"
      ? "Productos y precios"
      : data.tipo === "pagos"
        ? "Resumen de pagos"
        : "Tu comprobante está listo";

  // Nodo raíz único y capturable. Todo el contenido va dentro.
  return `
    <div id="${RECEIPT_ID}" style="width:${ANCHO}px;box-sizing:border-box;padding:40px;background:${FONDO};font-family:${SANS};color:${TEXTO};-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;">
      <div style="text-align:center;margin-bottom:20px;">
        <div style="width:56px;height:56px;border-radius:50%;background-color:${estilo.acentoSuave};border:1px solid ${BORDE};margin:0 auto 16px auto;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.05);${
          fotoPerfil
            ? `background-image:url('${fotoPerfil}');background-size:cover;background-position:center;background-repeat:no-repeat;`
            : `display:inline-flex;align-items:center;justify-content:center;`
        }">
          ${
            fotoPerfil
              ? ""
              : `<span style="font-family:${SERIF};font-size:14px;font-weight:700;color:${DORADO};">PM</span>`
          }
        </div>
        <h1 style="font-family:${SERIF};font-size:24px;font-weight:700;color:${TEXTO};margin:0 0 8px 0;line-height:1.3;word-break:break-word;">${saludo}</h1>
        <p style="font-family:${SANS};font-size:13px;color:${GRIS_CLARO};margin:0;line-height:1.4;">${subtitulo}</p>
      </div>

      <div style="background:${BLANCO};border-radius:${estilo.radio}px;padding:30px;box-shadow:${estilo.sombra};border:1px solid ${BORDE};">
        <div style="font-family:${SERIF};font-size:20px;font-weight:700;color:${TEXTO};margin-bottom:22px;line-height:1.3;text-align:left;">${tituloTarjeta}</div>
        <div style="width:100%;">${bloquesHTML}</div>
        ${saldoHTML}
        ${notasHTML}
      </div>

      ${footerHTML}
    </div>`;
}

/** Opciones tipadas de html2canvas (html2canvas 1.4 trae sus propios tipos). */
type Html2CanvasFn = (
  element: HTMLElement,
  options?: {
    scale?: number;
    useCORS?: boolean;
    logging?: boolean;
    backgroundColor?: string;
    allowTaint?: boolean;
    imageTimeout?: number;
    width?: number;
    height?: number;
  }
) => Promise<HTMLCanvasElement>;

/**
 * Carga html2canvas con un reintento.
 *
 * En la primera visita el service worker todavía se está instalando y el
 * `import()` dinámico puede fallar con "Loading chunk N failed". Reintentar una
 * vez, dejando pasar un tick, evita que el usuario pierda el comprobante por una
 * carrera del precache.
 */
async function cargarHtml2Canvas(): Promise<Html2CanvasFn> {
  const importar = async (): Promise<Html2CanvasFn> => {
    const modulo = await import("html2canvas");
    return (modulo.default ?? modulo) as unknown as Html2CanvasFn;
  };

  try {
    return await importar();
  } catch (error) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    try {
      return await importar();
    } catch {
      throw error;
    }
  }
}

/**
 * Genera la imagen PNG del comprobante.
 *
 * Estrategia a prueba de fallos:
 * 1) Inyecta el fragmento en un contenedor fuera de pantalla.
 * 2) Localiza el nodo raíz por id (nunca `firstElementChild`).
 * 3) Mide el nodo y captura con html2canvas.
 * 4) Limpia siempre el contenedor.
 */
export async function generarImagenRecibo(
  data: ReciboData & { tipo: TipoComprobante },
  tema: TemaRecibo = TEMA_RECIBO_DEFAULT,
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("El comprobante solo se puede generar en el navegador.");
  }

  const estilo = obtenerTemaRecibo(tema);

  // Aseguramos que las fuentes del sistema estén resueltas.
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      /* seguimos con la fuente de reserva */
    }
  }

  // Contenedor fuera del flujo y del viewport, pero con ancho definido.
  const contenedor = document.createElement("div");
  contenedor.setAttribute("data-receipt-host", "true");
  Object.assign(contenedor.style, {
    position: "absolute",
    top: "0",
    left: "-10000px",
    width: `${ANCHO}px`,
    pointerEvents: "none",
    zIndex: "-1",
    background: estilo.fondo,
  } satisfies Partial<CSSStyleDeclaration>);
  contenedor.innerHTML = crearHTML(data, tema);
  document.body.appendChild(contenedor);

  try {
    const nodo = contenedor.querySelector<HTMLElement>(`#${RECEIPT_ID}`);
    if (!nodo) {
      throw new Error("No se pudo construir el comprobante (nodo raíz ausente).");
    }

    // La foto de perfil se usa como background-image: hay que decodificarla
    // antes de capturar o html2canvas puede dibujar el círculo vacío.
    if (data.negocioFoto && /^data:image\//i.test(data.negocioFoto)) {
      await new Promise<void>((resolve) => {
        const imagen = new Image();
        imagen.onload = () => resolve();
        imagen.onerror = () => resolve();
        imagen.src = data.negocioFoto as string;
        if (imagen.complete) resolve();
      });
    }

    // Cualquier otra <img> del comprobante también debe estar lista.
    await Promise.all(
      Array.from(nodo.querySelectorAll("img")).map((img) =>
        img.complete
          ? img.decode().catch(() => undefined)
          : new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            }),
      ),
    );

    // Fuerza layout sincrónico antes de medir.
    const ancho = Math.max(nodo.scrollWidth, ANCHO);
    const alto = Math.max(nodo.scrollHeight, 1);
    nodo.style.width = `${ANCHO}px`;

    const html2canvas = await cargarHtml2Canvas();
    const canvas = await html2canvas(nodo, {
      scale: ESCALA,
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: estilo.fondo,
      imageTimeout: 15000,
      width: ANCHO,
    });

    if (!canvas || canvas.width < 2 || canvas.height < 2) {
      throw new Error(
        `El comprobante se generó vacío (${canvas?.width ?? 0}×${canvas?.height ?? 0}px).`
      );
    }

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((resultado) => resolve(resultado), "image/png");
    });

    if (!blob) throw new Error("No pudimos convertir el comprobante a imagen PNG.");
    // Log de diagnóstico útil para QA sin exponer datos sensibles.
    if (process.env.NODE_ENV !== "production") {
      console.info("[receipt] generado", { ancho, alto, salida: `${canvas.width}×${canvas.height}` });
    }
    return blob;
  } finally {
    if (contenedor.parentNode) contenedor.parentNode.removeChild(contenedor);
  }
}

/** Texto plano para el fallback de WhatsApp cuando no hay imagen. */
export function mensajeReciboTexto(data: ReciboData & { tipo: TipoComprobante }): string {
  const nombre = data.clienteNombre || "cliente";

  if (data.tipo === "pago") {
    const monto = Number.isFinite(data.montoPagado) ? data.montoPagado : 0;
    const estado = (data.saldoRestante ?? 0) > 0.01 ? "parcialmente pagado" : "pagado";
    return `¡Hola ${nombre}! Tu pago de ${formatMoney(monto)} ha sido ${estado}. Comprobante: ${data.comprobanteId.slice(
      0,
      8
    )}. - Paula M control`;
  }
  if (data.tipo === "estado_de_cuenta") {
    return `¡Hola ${nombre}! Te envío tu estado de cuenta con total de deuda de ${formatMoney(
      data.totalVenta ?? 0
    )}. - Paula M control`;
  }
  if (data.tipo === "catalogo") {
    return `¡Hola! Te comparto el catálogo disponible (${data.productos?.length ?? 0} productos). - Paula M control`;
  }
  if (data.tipo === "pagos") {
    return `¡Hola ${nombre}! Te comparto el resumen de tus pagos realizados. - Paula M control`;
  }
  if (data.tipo === "cta_cancelada") {
    return `¡Hola ${nombre}! Tu cuenta ha sido cancelada. Total: ${formatMoney(
      data.totalVenta ?? 0
    )}. - Paula M control`;
  }
  return `¡Hola ${nombre}! Venta registrada por ${formatMoney(
    data.totalVenta ?? 0
  )}. Comprobante: ${data.comprobanteId.slice(0, 8)}. - Paula M control`;
}

/** Descarga el comprobante como PNG con nombre estable. */
export async function descargarRecibo(blob: Blob, comprobanteId: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `comprobante_${slug(comprobanteId)}_${todayISO()}.png`;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  // Revocamos en el siguiente tick para no cortar la descarga.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ResultadoCompartir = "compartido" | "whatsapp" | "cancelado";

/**
 * Comparte el comprobante por WhatsApp.
 * Prefiere Web Share API con la imagen; si no está disponible, abre wa.me
 * con el texto del comprobante.
 */
export async function compartirReciboWhatsApp(
  data: ReciboData & { tipo: TipoComprobante },
  blobImage?: Blob
): Promise<ResultadoCompartir> {
  const mensaje = mensajeReciboTexto(data);
  const telefono = whatsappPhone(data.clienteTelefono);

  if (blobImage && typeof navigator !== "undefined" && typeof navigator.share === "function") {
    const archivo = new File(
      [blobImage],
      `comprobante_${slug(data.comprobanteId)}.png`,
      { type: "image/png" }
    );

    let puedeCompartirArchivo = false;
    try {
      puedeCompartirArchivo =
        typeof navigator.canShare === "function"
          ? navigator.canShare({ files: [archivo] })
          : false;
    } catch {
      puedeCompartirArchivo = false;
    }

    if (puedeCompartirArchivo) {
      try {
        await navigator.share({ title: "Comprobante", text: mensaje, files: [archivo] });
        return "compartido";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return "cancelado";
        // Cualquier otro error cae al fallback de wa.me.
      }
    }
  }

  const url = telefono
    ? `https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`
    : `https://wa.me/?text=${encodeURIComponent(mensaje)}`;
  window.open(url, "_blank", "noopener,noreferrer");
  return "whatsapp";
}
