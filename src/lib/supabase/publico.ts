import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente de Supabase SOLO para lectura pública (catálogo).
 *
 * Las páginas del catálogo se renderizan en el servidor y no tienen cookies:
 * usan la anon key y únicamente las RPC públicas (`catalogo_publico` y
 * `catalogo_producto_publico`), que son SECURITY DEFINER y devuelven solo
 * campos públicos. No se reutiliza el cliente del navegador a propósito.
 */

const PLACEHOLDER =
  /placeholder|tu[-_]?proyecto|your[-_]?project|example|changeme|xxx+/i;

export interface ConfiguracionSupabase {
  url: string;
  anonKey: string;
}

let clienteMemo: SupabaseClient | null = null;
let configMemo: ConfiguracionSupabase | null | undefined;

function leerConfiguracion(): ConfiguracionSupabase | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

  if (!url || !anonKey) return null;
  if (PLACEHOLDER.test(url) || PLACEHOLDER.test(anonKey)) return null;
  if (anonKey.length < 20) return null;

  try {
    const parseada = new URL(url);
    if (parseada.protocol !== "https:" && parseada.protocol !== "http:") {
      return null;
    }
  } catch {
    return null;
  }

  return { url, anonKey };
}

/** Credenciales públicas válidas, o `null` si faltan/están en placeholder. */
export function configuracionSupabasePublica(): ConfiguracionSupabase | null {
  if (configMemo === undefined) configMemo = leerConfiguracion();
  return configMemo;
}

/** ¿Hay credenciales reales? (sin ellas el catálogo no puede leer nada). */
export function isSupabasePublicoConfigurado(): boolean {
  return configuracionSupabasePublica() !== null;
}

/**
 * Cliente anónimo memoizado para el servidor.
 *
 * `persistSession: false` evita cualquier intento de tocar cookies o
 * localStorage en un contexto donde no existen.
 */
export function getSupabasePublico(): SupabaseClient | null {
  if (!isSupabasePublicoConfigurado()) return null;
  if (clienteMemo) return clienteMemo;

  const config = leerConfiguracion();
  if (!config) return null;

  configMemo = config;
  clienteMemo = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return clienteMemo;
}
