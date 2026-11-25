/**
 * Solicitud de acceso (lead) que se pide antes del registro con Google.
 *
 * Este módulo es puro a propósito: sin React, sin Supabase y sin Next, para
 * poder testearlo con `node --test`.
 *
 * - El formulario de `/registro` valida acá antes de habilitar el botón.
 * - El borrador se guarda en `localStorage` para no perder lo cargado si la
 *   persona recarga o vuelve desde Google.
 * - El **consentimiento nunca se restaura**: se vuelve a pedir siempre.
 * - `solicitudAccesoNube.ts` se encarga de la RPC (best-effort).
 */

export const SOLICITUD_STORAGE_KEY = "pm.solicitud-acceso.v1";
export const SOLICITUD_NOMBRE_MAX = 80;
export const SOLICITUD_NEGOCIO_MAX = 80;
export const SOLICITUD_WHATSAPP_MIN = 8;
export const SOLICITUD_WHATSAPP_MAX = 15;
export const SOLICITUD_TRABAJOS_MAX = 4;
export const SOLICITUD_RUBRO_OTRO_MAX = 60;

export const RUBROS = [
  { id: "ropa", etiqueta: "Ropa" },
  { id: "calzado", etiqueta: "Calzado" },
  { id: "accesorios", etiqueta: "Accesorios" },
  { id: "cosmetica", etiqueta: "Cosmética y perfumería" },
  { id: "bazar", etiqueta: "Bazar y regalería" },
  { id: "otro", etiqueta: "Otro" },
] as const;

export const EQUIPOS = [
  { id: "sola", etiqueta: "Solo yo" },
  { id: "2-5", etiqueta: "2 a 5 personas" },
  { id: "6-10", etiqueta: "6 a 10 personas" },
  { id: "mas-10", etiqueta: "Más de 10 personas" },
] as const;

export const TRABAJOS = [
  { id: "cuaderno", etiqueta: "Cuaderno o agenda" },
  { id: "planilla", etiqueta: "Planilla (Excel)" },
  { id: "whatsapp", etiqueta: "WhatsApp" },
  { id: "sistema", etiqueta: "Ya uso un sistema" },
] as const;

export type RubroSolicitud = (typeof RUBROS)[number]["id"];
export type EquipoSolicitud = (typeof EQUIPOS)[number]["id"];
export type TrabajoSolicitud = (typeof TRABAJOS)[number]["id"];

export interface DatosSolicitud {
  nombre: string;
  whatsapp: string;
  negocioNombre: string;
  rubro: RubroSolicitud | "";
  /** Detalle libre cuando el rubro es "otro" (kiosco, bebidas, ferretería…). */
  rubroOtro: string;
  equipo: EquipoSolicitud | "";
  trabajoActual: TrabajoSolicitud[];
  aceptaPrueba: boolean;
}

/** Borrador persistido: agrega el id de la solicitud en la nube (si se pudo). */
export interface BorradorSolicitud extends DatosSolicitud {
  idNube: string | null;
}

export type CampoSolicitud = keyof DatosSolicitud;
export type ErroresSolicitud = Partial<Record<CampoSolicitud, string>>;

export const SOLICITUD_VACIA: DatosSolicitud = {
  nombre: "",
  whatsapp: "",
  negocioNombre: "",
  rubro: "",
  rubroOtro: "",
  equipo: "",
  trabajoActual: [],
  aceptaPrueba: false,
};

/** Texto recortado, con espacios colapsados y tope de largo. */
function limpiarTexto(valor: unknown, max: number): string {
  return String(valor ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function normalizarNombre(valor: unknown): string {
  return limpiarTexto(valor, SOLICITUD_NOMBRE_MAX);
}

export function normalizarNegocio(valor: unknown): string {
  return limpiarTexto(valor, SOLICITUD_NEGOCIO_MAX);
}

export function normalizarRubroOtro(valor: unknown): string {
  return limpiarTexto(valor, SOLICITUD_RUBRO_OTRO_MAX);
}

/** Solo dígitos: el RPC y las CHECKs de la base esperan 8..15 números. */
export function normalizarWhatsapp(valor: unknown): string {
  return String(valor ?? "").replace(/\D/g, "");
}

export function whatsappValido(valor: string | null | undefined): boolean {
  const digitos = normalizarWhatsapp(valor);
  return (
    digitos.length >= SOLICITUD_WHATSAPP_MIN &&
    digitos.length <= SOLICITUD_WHATSAPP_MAX
  );
}

export function esRubroValido(valor: unknown): valor is RubroSolicitud {
  return RUBROS.some((rubro) => rubro.id === valor);
}

export function esEquipoValido(valor: unknown): valor is EquipoSolicitud {
  return EQUIPOS.some((equipo) => equipo.id === valor);
}

/** Trabajos válidos, únicos y con tope. */
export function normalizarTrabajos(valor: unknown): TrabajoSolicitud[] {
  if (!Array.isArray(valor)) return [];
  const vistos = new Set<TrabajoSolicitud>();
  for (const item of valor) {
    if (TRABAJOS.some((trabajo) => trabajo.id === item)) {
      vistos.add(item as TrabajoSolicitud);
    }
    if (vistos.size >= SOLICITUD_TRABAJOS_MAX) break;
  }
  return [...vistos];
}

/** Valida la solicitud completa. Devuelve errores por campo (vacío = OK). */
export function validarSolicitud(datos: DatosSolicitud): {
  ok: boolean;
  errores: ErroresSolicitud;
} {
  const errores: ErroresSolicitud = {};

  if (normalizarNombre(datos.nombre).length < 2) {
    errores.nombre = "Poné tu nombre.";
  }
  if (!whatsappValido(datos.whatsapp)) {
    errores.whatsapp = "Poné un WhatsApp con código de área (8 a 15 números).";
  }
  if (normalizarNegocio(datos.negocioNombre).length < 2) {
    errores.negocioNombre = "Poné el nombre del negocio.";
  }
  if (!esRubroValido(datos.rubro)) {
    errores.rubro = "Elegí el rubro del negocio.";
  } else if (
    datos.rubro === "otro" &&
    normalizarRubroOtro(datos.rubroOtro).length < 2
  ) {
    errores.rubroOtro = "Contanos qué rubro es (ej. kiosco, bebidas).";
  }
  if (!esEquipoValido(datos.equipo)) {
    errores.equipo = "Elegí cuántas personas trabajan con vos.";
  }
  if (normalizarTrabajos(datos.trabajoActual).length === 0) {
    errores.trabajoActual = "Marcá al menos una forma de trabajo.";
  }
  if (datos.aceptaPrueba !== true) {
    errores.aceptaPrueba =
      "Aceptá la prueba de 15 días y el modo lectura al vencer.";
  }

  return { ok: Object.keys(errores).length === 0, errores };
}

/** Datos normalizados, listos para guardar o enviar. */
export function normalizarSolicitud(datos: DatosSolicitud): DatosSolicitud {
  const rubro = esRubroValido(datos.rubro) ? datos.rubro : "";
  return {
    nombre: normalizarNombre(datos.nombre),
    whatsapp: normalizarWhatsapp(datos.whatsapp),
    negocioNombre: normalizarNegocio(datos.negocioNombre),
    rubro,
    rubroOtro: rubro === "otro" ? normalizarRubroOtro(datos.rubroOtro) : "",
    equipo: esEquipoValido(datos.equipo) ? datos.equipo : "",
    trabajoActual: normalizarTrabajos(datos.trabajoActual),
    aceptaPrueba: datos.aceptaPrueba === true,
  };
}

export function serializarSolicitud(
  datos: DatosSolicitud,
  idNube: string | null = null,
): string {
  const normalizados = normalizarSolicitud(datos);
  const borrador: BorradorSolicitud = {
    ...normalizados,
    // El consentimiento no se persiste: se vuelve a pedir al retomar.
    aceptaPrueba: false,
    idNube: idNube && idNube.trim() ? idNube.trim() : null,
  };
  return JSON.stringify(borrador);
}

/**
 * Reconstruye un borrador de forma defensiva. Devuelve `null` si el JSON está
 * roto o si falta lo mínimo para reconocer una solicitud.
 */
export function deserializarSolicitud(
  valor: string | null | undefined,
): BorradorSolicitud | null {
  if (!valor) return null;

  try {
    const crudo = JSON.parse(valor) as Partial<DatosSolicitud> & {
      idNube?: unknown;
    };

    const datos = normalizarSolicitud({
      nombre: typeof crudo.nombre === "string" ? crudo.nombre : "",
      whatsapp: typeof crudo.whatsapp === "string" ? crudo.whatsapp : "",
      negocioNombre:
        typeof crudo.negocioNombre === "string" ? crudo.negocioNombre : "",
      rubro: esRubroValido(crudo.rubro) ? crudo.rubro : "",
      rubroOtro:
        typeof crudo.rubroOtro === "string" ? crudo.rubroOtro : "",
      equipo: esEquipoValido(crudo.equipo) ? crudo.equipo : "",
      trabajoActual: normalizarTrabajos(crudo.trabajoActual),
      aceptaPrueba: false,
    });

    const tieneBase =
      datos.nombre.length >= 2 &&
      whatsappValido(datos.whatsapp) &&
      datos.negocioNombre.length >= 2;
    if (!tieneBase) return null;

    return {
      ...datos,
      aceptaPrueba: false,
      idNube:
        typeof crudo.idNube === "string" && crudo.idNube.trim()
          ? crudo.idNube.trim()
          : null,
    };
  } catch {
    return null;
  }
}

/** Nombre legible del rubro, incluyendo el detalle libre de "otro". */
export function descripcionRubro(datos: DatosSolicitud): string {
  const rubro = RUBROS.find((item) => item.id === datos.rubro);
  if (datos.rubro === "otro") {
    const detalle = normalizarRubroOtro(datos.rubroOtro);
    return detalle ? `Otro: ${detalle}` : "Otro";
  }
  return rubro?.etiqueta ?? "Otro";
}

/** Borrador guardado en este dispositivo (si hay). */
export function leerBorrador(): BorradorSolicitud | null {
  if (typeof window === "undefined") return null;
  try {
    return deserializarSolicitud(
      window.localStorage.getItem(SOLICITUD_STORAGE_KEY),
    );
  } catch {
    return null;
  }
}

/**
 * Id de la solicitud que quedó pendiente de vincular a la cuenta (Fase 88).
 * `null` si no hay borrador o ya se vinculó.
 */
export function idSolicitudPendiente(
  borrador: BorradorSolicitud | null | undefined,
): string | null {
  const id = (borrador?.idNube ?? "").trim();
  return id || null;
}

/** Guarda el borrador (sin el consentimiento). */
export function guardarBorrador(
  datos: DatosSolicitud,
  idNube: string | null = null,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SOLICITUD_STORAGE_KEY,
      serializarSolicitud(datos, idNube),
    );
  } catch {
    /* almacenamiento bloqueado: el formulario sigue funcionando */
  }
}

/** Borra el borrador (al crear el negocio o al cerrar el flujo). */
export function limpiarBorrador(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SOLICITUD_STORAGE_KEY);
  } catch {
    /* ignorado */
  }
}
