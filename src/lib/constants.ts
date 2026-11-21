import type { FrecuenciaCuota, MetodoPago } from "@/types/models";
import { getActiveUserId } from "@/lib/session";

export { TOLERANCIA_MONTO } from "@/lib/domain";

/**
 * Identificador del dueño de los datos en este dispositivo.
 *
 * Con sesión es el uid de Supabase; sin sesión, el invitado local. Se resuelve
 * al cargar el módulo: al iniciar/cerrar sesión la app se recarga para abrir la
 * base IndexedDB correcta (ver `lib/session.ts`).
 */
export const USER_ID_LOCAL = getActiveUserId();

/** Clave de la fila única de ajustes en IndexedDB. */
export const SETTINGS_KEY = "app.settings";

/** Clave de la fila donde el motor de sync guarda la última sincronización. */
export const LAST_SYNC_KEY = "sync.ultima";

/** Moneda de la app (es-AR). */
export const MONEDA = "ARS";

/** Umbral a partir del cual un stock se considera bajo (incluido el agotado). */
export const STOCK_BAJO_UMBRAL = 3;

/** Días que muestra la previsión del Balance. */
export const DIAS_PREVISION = 7;

export type TemaApp = "claro" | "oscuro" | "sistema";

export interface Settings {
  negocioNombre: string;
  negocioTelefono: string;
  /** Datos personales del dueño/a que se muestran en los comprobantes. */
  perfilNombre: string;
  perfilEmail: string;
  perfilDireccion: string;
  /** Fase 57: teléfono personal del miembro (no el del negocio). */
  perfilTelefono: string;
  /** Foto de perfil como data URL (JPEG comprimido). */
  perfilFoto: string;
  /** ISO de la última edición del perfil (para resolver conflictos con la nube). */
  perfilActualizadoEn: string;
  /** Plantilla de WhatsApp para recordar la cuota que vence hoy. */
  plantillaHoy: string;
  /** Plantilla de WhatsApp para reclamar una cuota vencida. */
  plantillaVencida: string;
  tema: TemaApp;
}

export const PLANTILLA_HOY_DEFAULT =
  "Hola {nombre}, te recuerdo la cuota {cuota} de {producto}: {monto}. Vence hoy. ¡Gracias! — {negocio}";

export const PLANTILLA_VENCIDA_DEFAULT =
  "Hola {nombre}, la cuota {cuota} de {producto} venció el {fecha}. Saldo pendiente: {monto}. ¡Gracias! — {negocio}";

export const DEFAULT_SETTINGS: Settings = {
  negocioNombre: "Paula M control",
  negocioTelefono: "",
  perfilNombre: "",
  perfilEmail: "",
  perfilDireccion: "",
  perfilTelefono: "",
  perfilFoto: "",
  perfilActualizadoEn: "",
  plantillaHoy: PLANTILLA_HOY_DEFAULT,
  plantillaVencida: PLANTILLA_VENCIDA_DEFAULT,
  tema: "sistema",
};

/** Variables disponibles en las plantillas de WhatsApp del Admin. */
export const VARIABLES_PLANTILLA: ReadonlyArray<{
  clave: string;
  descripcion: string;
}> = [
  { clave: "{nombre}", descripcion: "Nombre del cliente" },
  { clave: "{producto}", descripcion: "Producto de la venta" },
  { clave: "{cuota}", descripcion: "Número de cuota" },
  { clave: "{monto}", descripcion: "Saldo pendiente de la cuota" },
  { clave: "{fecha}", descripcion: "Fecha de vencimiento" },
  { clave: "{negocio}", descripcion: "Nombre del negocio" },
];

/** Catálogo de rubros de la libreta (ropa, calzado, cosmética, bazar). */
export const CATEGORIAS_PRODUCTO: ReadonlyArray<string> = [
  "Ropa",
  "Calzado",
  "Perfumería & Cosméticos",
  "Lencería",
  "Accesorios & Carteras",
  "Bazar & Hogar",
];

export const METODOS_PAGO: ReadonlyArray<{
  value: MetodoPago;
  label: string;
}> = [
  { value: "efectivo", label: "Efectivo" },
  { value: "transferencia", label: "Transferencia" },
  { value: "otro", label: "Otro" },
];

export const FRECUENCIAS: ReadonlyArray<{
  value: FrecuenciaCuota;
  label: string;
  detalle: string;
}> = [
  { value: "diario", label: "Diaria", detalle: "Una cuota por día" },
  { value: "semanal", label: "Semanal", detalle: "Una cuota por semana" },
  { value: "quincenal", label: "Quincenal", detalle: "Cada 15 días" },
  { value: "mensual", label: "Mensual", detalle: "Una cuota por mes" },
  {
    value: "personalizado",
    label: "Personalizada",
    detalle: "Se acuerda caso por caso",
  },
];

/** Etiqueta legible de un método de pago. */
export function etiquetaMetodoPago(metodo: MetodoPago): string {
  return METODOS_PAGO.find((opcion) => opcion.value === metodo)?.label ?? "Otro";
}

/** Etiqueta legible de una frecuencia de cuotas. */
export function etiquetaFrecuencia(frecuencia: FrecuenciaCuota): string {
  return (
    FRECUENCIAS.find((opcion) => opcion.value === frecuencia)?.label ??
    "Personalizada"
  );
}
