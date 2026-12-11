import { moduloDe, type ModuloIngreso } from "./authRoutes.ts";
import { normalizarWhatsapp, whatsappValido } from "./solicitudAcceso.ts";

/**
 * Puente con GADU Turnos (Fase 109).
 *
 * GADU Turnos manda gente a `/login` con `?origen=turnos&negocio=...&tel=...`
 * (y opcionalmente `?modulo=landing|catalogo`). Esos datos son un **prellenado**
 * del alta de comercio, no credenciales:
 *
 * - Se guardan en `sessionStorage` (por defecto) porque el redirect de OAuth es
 *   una navegación completa: el estado de React no sobrevive, el storage de la
 *   pestaña sí. No se usa `localStorage` para no filtrar PII entre cuentas;
 *   `limpiarPuenteTodo` solo barre restos legacy de versiones anteriores.
 * - Nunca se ponen en `next`: `rutaSegura` descarta cualquier cadena con `://`
 *   y el teléfono es un dato personal que no debe quedar en la URL del callback
 *   ni en logs de Auth.
 * - TTL corto (24 h) y se borra al usarlo. El consentimiento y el resto del
 *   flujo siguen siendo los de `solicitudAcceso.ts` / `OnboardingNegocio`.
 *
 * Módulo puro (sin React ni Supabase) para poder testearlo con `node --test`.
 * Las funciones de almacenamiento aceptan un almacén por parámetro: así se
 * prueban sin `window` y sin tocar el navegador de nadie.
 */

export const PUENTE_STORAGE_KEY = "pm.puente-turnos.v1";
export const PUENTE_AVISO_KEY = "pm.puente-turnos.aviso";
export const PUENTE_TTL_MS = 24 * 60 * 60 * 1000;
export const PUENTE_NEGOCIO_MAX = 80;
/** Margen para tolerar relojes adelantados sin aceptar datos "del futuro". */
const PUENTE_DESFASE_MAX_MS = 60 * 1000;

export type OrigenPuente = "turnos";

/** Lo que se lee de la URL antes de guardarlo. */
export interface DatosPuenteTurnos {
  origen: OrigenPuente;
  /** Nombre del negocio que ya existe en GADU Turnos (2..80, sin HTML). */
  negocio: string;
  /** Teléfono del comercio, sólo dígitos (8..15) o "". */
  tel: string;
  /** Módulo que GADU Turnos quiere abrir después del login. */
  modulo: ModuloIngreso | null;
}

/** Lo que queda guardado en el dispositivo. */
export interface PuenteTurnos extends DatosPuenteTurnos {
  /** `Date.now()` del momento en que se guardó. */
  guardadoEn: number;
}

/** Almacén mínimo compatible con `localStorage` / `sessionStorage`. */
export interface AlmacenPuente {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

function almacenDe(tipo: "local" | "session"): AlmacenPuente | null {
  if (typeof window === "undefined") return null;
  try {
    return tipo === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    // Safari privado / cookies bloqueadas: el flujo sigue sin puente.
    return null;
  }
}

/** Almacén persistente del dispositivo (o `null` si está bloqueado). */
export function almacenLocal(): AlmacenPuente | null {
  return almacenDe("local");
}

/** Almacén de la pestaña actual (usado para el puente y la marca de aviso). */
export function almacenSesion(): AlmacenPuente | null {
  return almacenDe("session");
}

/** Almacén del puente: sessionStorage para no filtrar PII entre cuentas. */
function almacenPuente(): AlmacenPuente | null {
  return almacenSesion();
}

/** Texto recortado, sin controles ni HTML, con espacios simples. */
function limpiarTexto(valor: unknown, max: number): string {
  return String(valor ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Nombre de negocio listo para prellenar el onboarding ("" si no sirve). */
export function normalizarNegocioPuente(valor: unknown): string {
  const texto = limpiarTexto(valor, PUENTE_NEGOCIO_MAX);
  return texto.length >= 2 ? texto : "";
}

/** Teléfono listo para prellenar (sólo dígitos válidos, "" si no sirve). */
export function normalizarTelPuente(valor: unknown): string {
  const digitos = normalizarWhatsapp(valor);
  return whatsappValido(digitos) ? digitos : "";
}

function parametrosDeBusqueda(
  search: string | null | undefined,
): URLSearchParams | null {
  const texto = String(search ?? "").trim();
  if (!texto) return null;
  try {
    return new URLSearchParams(texto.startsWith("?") ? texto.slice(1) : texto);
  } catch {
    return null;
  }
}

function datosDesdeParametros(
  parametros: URLSearchParams | null,
): DatosPuenteTurnos | null {
  if (!parametros) return null;

  const origen = String(parametros.get("origen") ?? "")
    .trim()
    .toLowerCase();
  if (origen !== "turnos") return null;

  const negocio = normalizarNegocioPuente(parametros.get("negocio"));
  const tel = normalizarTelPuente(parametros.get("tel"));
  const modulo = moduloDe(parametros.get("modulo"));

  // Sin nada útil que prellenar ni abrir no hay puente que guardar.
  if (!negocio && !tel && !modulo) return null;

  return { origen: "turnos", negocio, tel, modulo };
}

/**
 * Lee el puente desde la URL del login.
 *
 * `search` es `window.location.search`. `next` es el destino que trae el login:
 * si el middleware movió un deep link, `origen`/`modulo` pueden venir dentro de
 * `next` en lugar de la barra de direcciones.
 */
export function leerPuenteDesdeBusqueda(
  search: string | null | undefined,
  next?: string | null,
): DatosPuenteTurnos | null {
  const propio = datosDesdeParametros(parametrosDeBusqueda(search));
  if (propio) return propio;

  const ruta = String(next ?? "").trim();
  const indice = ruta.indexOf("?");
  if (indice < 0) return null;
  return datosDesdeParametros(parametrosDeBusqueda(ruta.slice(indice)));
}

/**
 * Guarda el puente (o lo borra si no hay nada útil).
 *
 * `ahora` se puede fijar en los tests; en la app es `Date.now()`.
 */
export function guardarPuente(
  datos: DatosPuenteTurnos | null | undefined,
  almacen: AlmacenPuente | null = almacenPuente(),
  ahora: number = Date.now(),
): void {
  if (!almacen) return;
  try {
    if (!datos || datos.origen !== "turnos") {
      almacen.removeItem(PUENTE_STORAGE_KEY);
      return;
    }

    const limpio: PuenteTurnos = {
      origen: "turnos",
      negocio: normalizarNegocioPuente(datos.negocio),
      tel: normalizarTelPuente(datos.tel),
      modulo: moduloDe(datos.modulo),
      guardadoEn: ahora,
    };

    if (!limpio.negocio && !limpio.tel && !limpio.modulo) {
      almacen.removeItem(PUENTE_STORAGE_KEY);
      return;
    }

    almacen.setItem(PUENTE_STORAGE_KEY, JSON.stringify(limpio));
  } catch {
    // Almacenamiento bloqueado o lleno: el alta funciona igual, sin prellenado.
  }
}

/**
 * Puente guardado en este dispositivo, o `null`.
 *
 * Borra lo vencido, lo corrupto y lo que ya no reconoce como puente de Turnos.
 */
export function leerPuente(
  almacen: AlmacenPuente | null = almacenPuente(),
  ahora: number = Date.now(),
): PuenteTurnos | null {
  if (!almacen) return null;

  try {
    const crudo = almacen.getItem(PUENTE_STORAGE_KEY);
    if (!crudo) return null;

    const datos = JSON.parse(crudo) as Partial<PuenteTurnos> | null;
    if (!datos || typeof datos !== "object" || datos.origen !== "turnos") {
      almacen.removeItem(PUENTE_STORAGE_KEY);
      return null;
    }

    const guardadoEn = Number(datos.guardadoEn);
    const edad = ahora - guardadoEn;
    if (
      !Number.isFinite(guardadoEn) ||
      edad > PUENTE_TTL_MS ||
      edad < -PUENTE_DESFASE_MAX_MS
    ) {
      almacen.removeItem(PUENTE_STORAGE_KEY);
      return null;
    }

    const puente: PuenteTurnos = {
      origen: "turnos",
      negocio: normalizarNegocioPuente(datos.negocio),
      tel: normalizarTelPuente(datos.tel),
      modulo: moduloDe(datos.modulo),
      guardadoEn,
    };

    if (!puente.negocio && !puente.tel && !puente.modulo) {
      almacen.removeItem(PUENTE_STORAGE_KEY);
      return null;
    }

    return puente;
  } catch {
    // JSON roto: se descarta para no reintentar en cada carga.
    try {
      almacen.removeItem(PUENTE_STORAGE_KEY);
    } catch {
      // ignorado
    }
    return null;
  }
}

/** Borra el puente de la pestaña (al crear el negocio, guardar o descartar). */
export function limpiarPuente(
  almacen: AlmacenPuente | null = almacenSesion(),
): void {
  if (!almacen) return;
  try {
    almacen.removeItem(PUENTE_STORAGE_KEY);
  } catch {
    // ignorado
  }
}

/**
 * Borra el puente de todos los almacenes.
 *
 * `limpiarPuente()` limpia la pestaña (sessionStorage). Este barrido extra
 * elimina restos de versiones anteriores que hayan quedado en localStorage y
 * se usa al cerrar sesión, cambiar de cuenta, crear el negocio o descartar el
 * aviso de Turnos.
 */
export function limpiarPuenteTodo(
  sesion: AlmacenPuente | null = almacenSesion(),
  local: AlmacenPuente | null = almacenLocal(),
): void {
  limpiarPuente(sesion);
  limpiarPuente(local);
}

/* -------------------------------------------------------------------------- */
/* Aviso de "conectá tu agenda" en /mi-pagina                                 */
/* -------------------------------------------------------------------------- */

/** ¿El aviso ya se mostró en esta pestaña? Evita repetirlo en cada recarga. */
export function avisoTurnosYaVisto(
  almacen: AlmacenPuente | null = almacenSesion(),
): boolean {
  if (!almacen) return false;
  try {
    return almacen.getItem(PUENTE_AVISO_KEY) === "1";
  } catch {
    return false;
  }
}

/** Marca el aviso como visto en esta pestaña. */
export function marcarAvisoTurnosVisto(
  almacen: AlmacenPuente | null = almacenSesion(),
): void {
  if (!almacen) return;
  try {
    almacen.setItem(PUENTE_AVISO_KEY, "1");
  } catch {
    // ignorado
  }
}

/** Limpia la marca (sólo la usan los tests y un cierre de sesión explícito). */
export function limpiarAvisoTurnos(
  almacen: AlmacenPuente | null = almacenSesion(),
): void {
  if (!almacen) return;
  try {
    almacen.removeItem(PUENTE_AVISO_KEY);
  } catch {
    // ignorado
  }
}
