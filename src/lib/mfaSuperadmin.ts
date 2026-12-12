"use client";

/**
 * Wrapper de Supabase Auth MFA para el SuperAdmin de GADU Control.
 *
 * No implementa bypass: si la cuenta no tiene un factor TOTP verificado, ofrece
 * enrolarse; si lo tiene pero la sesión está en `aal1`, exige el código.
 *
 * Nota de seguridad: este módulo es la capa de UI. La autorización real de los
 * datos sigue estando en RLS/RPC; el endurecimiento `aal2` del servidor es un
 * paso posterior, no se simula acá.
 */

export type NivelAal = "aal1" | "aal2" | null;

export type EstadoFactorMfa = "verified" | "unverified" | string;

export interface FactorMfa {
  id: string;
  tipo: string;
  estado: EstadoFactorMfa;
  nombre: string | null;
}

export interface EstadoMfa {
  currentLevel: NivelAal;
  nextLevel: NivelAal;
  factors: FactorMfa[];
}

export interface DatosEnrolamientoMfa {
  factorId: string;
  /** SVG o data URI devuelto por Supabase. */
  qrCode: string;
  secret: string;
  uri: string;
}

export type ResultadoMfa<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type VistaMfa = "cargando" | "enrolar" | "verificar" | "verificado";

/** Normaliza el nivel que devuelve Supabase (puede ser string libre). */
export function normalizarNivel(valor: string | null | undefined): NivelAal {
  if (valor === "aal2") return "aal2";
  if (valor === "aal1") return "aal1";
  return null;
}

/** Busca un TOTP verificado; ignora phone/webauthn y factores sin verificar. */
export function factorTotpVerificado(
  factores: readonly FactorMfa[],
): FactorMfa | null {
  return (
    factores.find(
      (factor) => factor.tipo === "totp" && factor.estado === "verified",
    ) ?? null
  );
}

/** Factores TOTP abandonados que nunca se verificaron. */
export function factoresTotpSinVerificar(
  factores: readonly FactorMfa[],
): FactorMfa[] {
  return factores.filter(
    (factor) => factor.tipo === "totp" && factor.estado === "unverified",
  );
}

/**
 * Decide qué pantalla mostrar.
 *
 * - `aal2` ya está verificado.
 * - Hay TOTP verificado pero la sesión es aal1 => verificar.
 * - No hay TOTP verificado => enrolar.
 */
export function resolverVistaMfa(estado: EstadoMfa): VistaMfa {
  if (estado.currentLevel === "aal2") return "verificado";
  if (factorTotpVerificado(estado.factors)) return "verificar";
  return "enrolar";
}

/** Solo dígitos, máximo 6. */
export function normalizarCodigoTotp(valor: unknown): string {
  return String(valor ?? "")
    .replace(/\D/g, "")
    .slice(0, 6);
}

export function codigoTotpValido(valor: unknown): boolean {
  const limpio = String(valor ?? "").replace(/\D/g, "");
  return /^\d{6}$/.test(limpio);
}

/**
 * Convierte el `qr_code` de Supabase en un `src` seguro para `<img>`.
 * Supabase documenta que hay que prepender el prefijo data: si viene SVG.
 */
export function qrParaSrc(qrCode: string): string {
  const limpio = String(qrCode ?? "").trim();
  if (!limpio) return "";
  if (limpio.startsWith("data:")) return limpio;
  if (limpio.startsWith("<svg")) {
    return `data:image/svg+xml;utf-8,${encodeURIComponent(limpio)}`;
  }
  return limpio;
}

/** Traduce errores de Supabase Auth MFA sin mostrar SQL ni detalles crudos. */
export function mensajeErrorMfa(error: unknown): string {
  const codigo =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const mensaje =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : "";
  const texto = `${codigo} ${mensaje}`.toLowerCase();

  if (texto.includes("expired") || texto.includes("challenge")) {
    return "El código venció. Generá uno nuevo e intentá otra vez.";
  }
  if (
    texto.includes("invalid") &&
    (texto.includes("totp") ||
      texto.includes("code") ||
      texto.includes("otp") ||
      texto.includes("grant"))
  ) {
    return "Código incorrecto. Revisá la app autenticadora e intentá de nuevo.";
  }
  if (texto.includes("too many") || texto.includes("rate")) {
    return "Demasiados intentos. Esperá un momento y volvé a probar.";
  }
  if (texto.includes("factor") && texto.includes("not found")) {
    return "Ese factor ya no existe. Recargá la pantalla.";
  }
  if (texto.includes("not enabled") || texto.includes("mfa_disabled")) {
    return "El segundo factor no está habilitado en Supabase Auth.";
  }
  return "No pudimos verificar el segundo factor. Probá de nuevo.";
}

async function obtenerCliente() {
  const { getSupabaseClient } = await import("@/lib/supabase/client");
  return getSupabaseClient();
}

/** Lee AAL actual/siguiente y todos los factores de la cuenta. */
export async function leerEstadoMfa(): Promise<ResultadoMfa<EstadoMfa>> {
  const cliente = await obtenerCliente();
  if (!cliente) {
    return { ok: false, error: "Supabase Auth no está configurado." };
  }

  try {
    const aal = await cliente.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal.error) {
      return { ok: false, error: mensajeErrorMfa(aal.error) };
    }

    const lista = await cliente.auth.mfa.listFactors();
    if (lista.error) {
      return { ok: false, error: mensajeErrorMfa(lista.error) };
    }

    const factors: FactorMfa[] = (lista.data?.all ?? []).map((factor) => ({
      id: factor.id,
      tipo: factor.factor_type,
      estado: factor.status,
      nombre: factor.friendly_name ?? null,
    }));

    return {
      ok: true,
      data: {
        currentLevel: normalizarNivel(aal.data?.currentLevel),
        nextLevel: normalizarNivel(aal.data?.nextLevel),
        factors,
      },
    };
  } catch (error) {
    return { ok: false, error: mensajeErrorMfa(error) };
  }
}

/** Crea un factor TOTP sin verificar y devuelve QR/clave manual. */
export async function iniciarEnrolamientoTotp(): Promise<
  ResultadoMfa<DatosEnrolamientoMfa>
> {
  const cliente = await obtenerCliente();
  if (!cliente) {
    return { ok: false, error: "Supabase Auth no está configurado." };
  }

  try {
    const { data, error } = await cliente.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "GADU Control · Superadmin",
    });

    if (error || !data?.totp) {
      return { ok: false, error: mensajeErrorMfa(error) };
    }

    return {
      ok: true,
      data: {
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
        uri: data.totp.uri,
      },
    };
  } catch (error) {
    return { ok: false, error: mensajeErrorMfa(error) };
  }
}

/** Crea un challenge TOTP para un factor ya verificado. */
export async function crearChallengeTotp(
  factorId: string,
): Promise<ResultadoMfa<{ challengeId: string; expiresAt: number | null }>> {
  const cliente = await obtenerCliente();
  if (!cliente) {
    return { ok: false, error: "Supabase Auth no está configurado." };
  }

  try {
    const { data, error } = await cliente.auth.mfa.challenge({ factorId });
    if (error || !data?.id) {
      return { ok: false, error: mensajeErrorMfa(error) };
    }

    return {
      ok: true,
      data: {
        challengeId: data.id,
        expiresAt: data.expires_at ?? null,
      },
    };
  } catch (error) {
    return { ok: false, error: mensajeErrorMfa(error) };
  }
}

/** Verifica el código TOTP; si Supabase lo acepta, la sesión pasa a aal2. */
export async function verificarCodigoTotp(
  factorId: string,
  challengeId: string,
  codigo: string,
): Promise<ResultadoMfa<true>> {
  if (!codigoTotpValido(codigo)) {
    return { ok: false, error: "Ingresá los 6 dígitos del código." };
  }

  const cliente = await obtenerCliente();
  if (!cliente) {
    return { ok: false, error: "Supabase Auth no está configurado." };
  }

  try {
    const { error } = await cliente.auth.mfa.verify({
      factorId,
      challengeId,
      code: normalizarCodigoTotp(codigo),
    });

    if (error) {
      return { ok: false, error: mensajeErrorMfa(error) };
    }

    return { ok: true, data: true };
  } catch (error) {
    return { ok: false, error: mensajeErrorMfa(error) };
  }
}

/** Elimina un factor (usado para limpiar enrolamientos abandonados). */
export async function desenrolarFactor(
  factorId: string,
): Promise<ResultadoMfa<true>> {
  const cliente = await obtenerCliente();
  if (!cliente) {
    return { ok: false, error: "Supabase Auth no está configurado." };
  }

  try {
    const { error } = await cliente.auth.mfa.unenroll({ factorId });
    if (error) return { ok: false, error: mensajeErrorMfa(error) };
    return { ok: true, data: true };
  } catch (error) {
    return { ok: false, error: mensajeErrorMfa(error) };
  }
}

/**
 * Limpia factores TOTP abandonados antes de enrolar uno nuevo.
 *
 * Best-effort: nunca desenrola un factor `verified`. Si Supabase no responde,
 * el enrolamiento sigue su curso normal.
 */
export async function limpiarFactoresTotpSinVerificar(): Promise<
  ResultadoMfa<number>
> {
  const cliente = await obtenerCliente();
  if (!cliente) {
    return { ok: false, error: "Supabase Auth no está configurado." };
  }

  try {
    const lista = await cliente.auth.mfa.listFactors();
    if (lista.error) {
      return { ok: false, error: mensajeErrorMfa(lista.error) };
    }

    const factores: FactorMfa[] = (lista.data?.all ?? []).map((factor) => ({
      id: factor.id,
      tipo: factor.factor_type,
      estado: factor.status,
      nombre: factor.friendly_name ?? null,
    }));
    const pendientes = factoresTotpSinVerificar(factores);

    let eliminados = 0;
    for (const factor of pendientes) {
      const { error } = await cliente.auth.mfa.unenroll({
        factorId: factor.id,
      });
      if (!error) eliminados += 1;
    }

    return { ok: true, data: eliminados };
  } catch (error) {
    return { ok: false, error: mensajeErrorMfa(error) };
  }
}

/** Cierra la sesión completa y vuelve al login, igual que el resto del panel. */
export async function cerrarSesionMfa(): Promise<void> {
  const { cerrarSesionCompleta } = await import("@/lib/sesionSalida");
  await cerrarSesionCompleta();
}
