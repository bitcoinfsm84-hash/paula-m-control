/**
 * Simulación manual del dólar blue (Fase 89).
 *
 * Sirve para que el Superadmin pruebe escenarios (ej. "¿cómo quedaría el plan
 * con el blue a $1.800?") **sin tocar Supabase ni la cotización real**.
 *
 * - Vive sólo en `localStorage` del dispositivo.
 * - Mientras está activa, los editores de planes muestran los valores
 *   simulados y **bloquean el guardado** (para no persistir un ARS irreal).
 * - Nunca se envía al servidor.
 */

export const CLAVE_OVERRIDE_BLUE = "pm:cotizacion:override";

function almacen(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Blue simulado guardado, o `null` si no hay simulación activa. */
export function leerOverrideBlue(): number | null {
  const store = almacen();
  if (!store) return null;
  try {
    const crudo = Number(store.getItem(CLAVE_OVERRIDE_BLUE));
    return Number.isFinite(crudo) && crudo > 0 ? crudo : null;
  } catch {
    return null;
  }
}

/** Guarda (o borra, con `null`) la simulación del blue. */
export function guardarOverrideBlue(valor: number | null): number | null {
  const store = almacen();
  if (!store) return null;

  const numero = Number(valor);
  const sano =
    valor !== null && Number.isFinite(numero) && numero > 0
      ? Math.round(numero * 100) / 100
      : null;

  try {
    if (sano === null) store.removeItem(CLAVE_OVERRIDE_BLUE);
    else store.setItem(CLAVE_OVERRIDE_BLUE, String(sano));
  } catch {
    /* storage bloqueado o lleno */
  }

  return sano;
}
