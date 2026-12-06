// Imports relativos con extensión `.ts`: este módulo se testea con node --test
// (no resuelve el alias `@/`).
import { formatDateShort } from "../../../lib/format.ts";
import {
  formatearArs,
  MENSAJE_FOUNDER_NO_RECARGA,
} from "../../../lib/suscripcion.ts";

/**
 * Decisiones puras del panel de suscripciones del superadmin (Fase 4).
 *
 * Sin React ni Supabase: validaciones de formularios, búsqueda de negocios,
 * textos del recibo y mensajes de error se testean en `node --test`.
 */

/** Campos mínimos para buscar un negocio. */
export interface NegocioBuscable {
  nombreNegocio: string;
  slug: string | null;
  dueno: {
    email: string | null;
    nombre: string | null;
  };
}

/** Normaliza para buscar sin acentos y sin distinguir mayúsculas. */
function normalizar(valor: string | null | undefined): string {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Filtra negocios por nombre, slug o email/nombre del dueño.
 * Una búsqueda vacía devuelve todos, sin mutar la lista original.
 */
export function filtrarNegocios<T extends NegocioBuscable>(
  negocios: readonly T[],
  busqueda: string | null | undefined,
): T[] {
  const termino = normalizar(busqueda);
  if (!termino) return [...negocios];

  return negocios.filter((negocio) => {
    const campos = [
      negocio.nombreNegocio,
      negocio.slug,
      negocio.dueno.email,
      negocio.dueno.nombre,
    ];
    return campos.some((campo) => normalizar(campo).includes(termino));
  });
}

/** Campos mínimos para filtrar por estado/licencia. */
export interface NegocioFiltrable {
  suscripcion: {
    esLifetime: boolean;
    estadoEfectivo: string;
    bloqueada: boolean;
  };
}

/** Filtros rápidos del panel de negocios (Fase B). */
export type FiltroNegocios =
  | "todos"
  | "founder"
  | "activo"
  | "trial"
  | "vencido"
  | "bloqueado";

/**
 * Filtra por estado efectivo o por licencia Founder.
 *
 * Los Founders se excluyen de `activo`/`trial`/`vencido`/`bloqueado` a
 * propósito: su estado real es la licencia vitalicia, no el ciclo de cobro
 * (mismo criterio que `admin_metricas_saas`).
 */
export function filtrarPorEstado<T extends NegocioFiltrable>(
  negocios: readonly T[],
  filtro: FiltroNegocios | null | undefined,
): T[] {
  const activo = filtro ?? "todos";
  if (activo === "todos") return [...negocios];

  return negocios.filter((negocio) => {
    const sus = negocio.suscripcion;
    switch (activo) {
      case "founder":
        return sus.esLifetime === true;
      case "bloqueado":
        return !sus.esLifetime && sus.bloqueada === true;
      case "activo":
        return !sus.esLifetime && sus.estadoEfectivo === "activo";
      case "trial":
        return !sus.esLifetime && sus.estadoEfectivo === "trial";
      case "vencido":
        return !sus.esLifetime && sus.estadoEfectivo === "vencido";
      default:
        return true;
    }
  });
}

/** Etiqueta visible de cada filtro (para los chips del panel). */
export const ETIQUETA_FILTRO: Record<FiltroNegocios, string> = {
  todos: "Todos",
  founder: "Founders",
  activo: "Activo",
  trial: "Trial",
  vencido: "Vencido",
  bloqueado: "Bloqueado",
};

/**
 * Motivo de la licencia Founder listo para guardar: sin controles, con
 * espacios colapsados y recortado a 280 caracteres. `null` si quedó vacío.
 *
 * Es solo higiene de datos: el escape lo hace React al renderizar.
 */
export function limpiarMotivoFounder(
  valor: string | null | undefined,
): string | null {
  const limpio = (valor ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!limpio) return null;
  return limpio.slice(0, 280);
}

/** Número desde el texto del formulario (acepta coma o punto decimal). */
export function parsearMontoUsd(
  valor: string | number | null | undefined,
): number {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : NaN;

  const limpio = (valor ?? "")
    .trim()
    .replace(/\s/g, "")
    .replace(/us\$/gi, "")
    .replace(/\$/g, "")
    .replace(",", ".");

  if (!limpio) return NaN;
  const numero = Number(limpio);
  return Number.isFinite(numero) ? numero : NaN;
}

export interface MontoValidado {
  ok: boolean;
  monto: number;
  error?: string;
}

/** Valida el monto de una carga de saldo: ARS > 0, redondeado a centavos. */
export function validarMontoArs(
  valor: string | number | null | undefined,
): MontoValidado {
  const monto = parsearMontoUsd(valor);
  if (!Number.isFinite(monto)) {
    return { ok: false, monto: 0, error: "Escribí un monto en pesos." };
  }
  if (monto <= 0) {
    return {
      ok: false,
      monto: 0,
      error: "El monto tiene que ser mayor a 0.",
    };
  }
  return { ok: true, monto: Math.round(monto * 100) / 100 };
}

export interface ComprobanteValidado {
  ok: boolean;
  /** URL limpia o `null` si el campo quedó vacío. */
  url: string | null;
  error?: string;
}

/** El comprobante es opcional; si viene, tiene que ser un link http(s). */
export function validarComprobante(
  valor: string | null | undefined,
): ComprobanteValidado {
  const texto = (valor ?? "").trim();
  if (!texto) return { ok: true, url: null };

  try {
    const url = new URL(texto);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return {
        ok: false,
        url: null,
        error: "El comprobante tiene que ser un link http(s).",
      };
    }
    return { ok: true, url: texto };
  } catch {
    return {
      ok: false,
      url: null,
      error: "El comprobante tiene que ser un link válido.",
    };
  }
}

export interface FormularioPlanValores {
  nombre: string;
  /** Código estable del plan; si falta se deriva del nombre. */
  codigo?: string;
  precioUsd: string | number;
  limiteEmpleados: string | number;
  limiteRevendedores: string | number;
  limiteProductos?: string | number;
  liberaLanding?: boolean;
  temasLanding?: string[];
  disenosLanding?: string[];
  diasDuracion: string | number;
}

export interface PlanValidado {
  ok: boolean;
  error?: string;
  plan?: {
    nombre: string;
    codigo: string;
    precioUsd: number;
    limiteEmpleados: number;
    limiteRevendedores: number;
    limiteProductos: number;
    liberaLanding: boolean;
    temasLanding: string[];
    disenosLanding: string[];
    diasDuracion: number;
  };
}

/** Código estable para `planes.codigo` a partir de un nombre libre. */
export function codigoPlanDesdeNombre(valor: string | null | undefined): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function parsearEntero(valor: string | number): number | null {
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? Math.trunc(valor) : null;
  }
  const limpio = (valor ?? "").trim().replace(",", ".");
  if (!limpio) return null;
  const numero = Number(limpio);
  return Number.isFinite(numero) ? Math.trunc(numero) : null;
}

/**
 * Valida el formulario de alta/edición de un plan.
 *
 * Precio y límites nunca negativos (la base también lo exige); la duración
 * mínima es 1 día para que el plan tenga sentido.
 */
export function validarPlanFormulario(
  datos: FormularioPlanValores,
): PlanValidado {
  const nombre = (datos.nombre ?? "").trim();
  if (nombre.length < 2) {
    return { ok: false, error: "Poné un nombre de plan (mínimo 2 letras)." };
  }

  const precio = parsearMontoUsd(datos.precioUsd);
  if (!Number.isFinite(precio)) {
    return { ok: false, error: "El precio tiene que ser un número." };
  }
  if (precio < 0) {
    return { ok: false, error: "El precio no puede ser negativo." };
  }

  const codigo = codigoPlanDesdeNombre(datos.codigo || nombre);
  if (!codigo) {
    return { ok: false, error: "Poné un código de plan válido." };
  }
  if (codigo === "freemium" && precio !== 0) {
    return { ok: false, error: "El plan Freemium tiene que tener precio 0." };
  }
  if (precio === 0 && codigo !== "freemium") {
    return {
      ok: false,
      error: "Solo el plan Freemium puede tener precio 0.",
    };
  }

  const empleados = parsearEntero(datos.limiteEmpleados);
  if (empleados === null || empleados < 0) {
    return {
      ok: false,
      error: "El límite de empleadas no puede ser negativo.",
    };
  }

  const revendedores = parsearEntero(datos.limiteRevendedores);
  if (revendedores === null || revendedores < 0) {
    return {
      ok: false,
      error: "El límite de revendedoras no puede ser negativo.",
    };
  }

  const productos = parsearEntero(datos.limiteProductos ?? 30);
  if (productos === null || productos < 0) {
    return {
      ok: false,
      error: "El límite de productos no puede ser negativo.",
    };
  }

  const dias = parsearEntero(datos.diasDuracion);
  if (dias === null || dias < 1) {
    return {
      ok: false,
      error: "La duración tiene que ser de al menos 1 día.",
    };
  }

  const limpiarLista = (valor: unknown): string[] =>
    Array.isArray(valor)
      ? [...new Set(
          valor
            .map((item) => String(item ?? "").trim())
            .filter(Boolean),
        )].slice(0, 20)
      : [];

  return {
    ok: true,
    plan: {
      nombre,
      codigo,
      precioUsd: Math.round(precio * 100) / 100,
      limiteEmpleados: empleados,
      limiteRevendedores: revendedores,
      limiteProductos: productos,
      liberaLanding: datos.liberaLanding === true,
      temasLanding: limpiarLista(datos.temasLanding),
      disenosLanding: limpiarLista(datos.disenosLanding),
      diasDuracion: dias,
    },
  };
}

/** ¿El error de Supabase es "falta correr el SQL de la Fase 4"? */
export function pareceFaltaSql(error: string | null | undefined): boolean {
  const texto = (error ?? "").toLowerCase();
  return (
    texto.includes("does not exist") ||
    texto.includes("could not find the table") ||
    texto.includes("schema cache") ||
    texto.includes("no existe la relación") ||
    texto.includes("pgrst205")
  );
}

/** Mensaje legible para los motivos de `cargar_saldo_negocio`. */
export function mensajeErrorSaldo(
  motivo: string | null | undefined,
): string {
  switch (motivo) {
    case "no_superadmin":
      return "Solo una cuenta superadmin puede cargar saldo.";
    case "monto_invalido":
      return "El monto tiene que ser mayor a 0.";
    case "no_existe":
      return "Ese negocio ya no existe. Recargá la lista.";
    case "es_founder":
      return MENSAJE_FOUNDER_NO_RECARGA;
    case "sin_sql":
      return "Falta aplicar el SQL de la Fase 4 (suscripciones).";
    default:
      return "No pudimos cargar el saldo. Probá de nuevo.";
  }
}

/** Mensaje legible para el alta/edición de planes (nunca SQL crudo). */
export function mensajeErrorPlan(error: string | null | undefined): string {
  const texto = (error ?? "").trim();
  if (!texto) return "No pudimos guardar el plan. Probá de nuevo.";
  if (pareceFaltaSql(texto)) {
    return "Falta aplicar el SQL de la Fase 4 (suscripciones).";
  }
  // Los mensajes de validación de la fundación son cortos y en español.
  if (texto.length <= 120 && !/[{}]/.test(texto)) return texto;
  return "No pudimos guardar el plan. Probá de nuevo.";
}

/** Texto corto del motivo de bloqueo (null si no está bloqueada). */
export function textoMotivoBloqueo(
  motivo: string | null | undefined,
): string | null {
  if (motivo === "vencida") return "Suscripción vencida";
  if (motivo === "sin_saldo") return "Sin saldo prepago";
  if (motivo === "sin_suscripcion") return "Sin suscripción";
  return null;
}

function contar(
  cantidad: number,
  singular: string,
  plural: string,
): string {
  return `${cantidad} ${cantidad === 1 ? singular : plural}`;
}

/** "1 admin · 2 empleadas · 0 revendedoras" para la fila del negocio. */
export function textoUso(uso: {
  administradores: number;
  empleados: number;
  revendedores: number;
}): string {
  return [
    contar(uso.administradores, "admin", "admins"),
    contar(uso.empleados, "empleada", "empleadas"),
    contar(uso.revendedores, "revendedora", "revendedoras"),
  ].join(" · ");
}

export interface DatosMensajeRecibo {
  negocioNombre: string;
  monto: number;
  saldoDisponible: number;
  fechaVencimiento?: string | null;
  planNombre?: string | null;
}

/** Texto que acompaña la imagen del recibo en WhatsApp. */
export function mensajeReciboPago(datos: DatosMensajeRecibo): string {
  const partes = [
    `¡Hola! Recibimos el pago de ${formatearArs(datos.monto)} de ${datos.negocioNombre.trim()}.`,
    `Saldo disponible: ${formatearArs(datos.saldoDisponible)}.`,
  ];

  if (datos.fechaVencimiento) {
    partes.push(`Próximo vencimiento: ${formatDateShort(datos.fechaVencimiento)}.`);
  }
  if (datos.planNombre?.trim()) {
    partes.push(`Plan: ${datos.planNombre.trim()}.`);
  }

  partes.push("¡Gracias! — GADU Control");
  return partes.join(" ");
}

/** Número de recibo estable y legible: `PM-AAAAMMDD-XXXX`. */
export function numeroRecibo(fecha: Date, negocioId: string): string {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  const sufijo =
    (negocioId ?? "").replace(/-/g, "").slice(0, 4).toUpperCase() || "0000";
  return `PM-${anio}${mes}${dia}-${sufijo}`;
}

/** Nombre de archivo del PNG del recibo (sin caracteres raros). */
export function nombreArchivoRecibo(
  slug: string | null | undefined,
  numero: string,
): string {
  const base =
    (slug ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "negocio";
  return `recibo-${base}-${numero}.png`;
}
