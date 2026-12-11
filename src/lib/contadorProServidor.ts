import { unstable_cache } from "next/cache";

import {
  conTimeoutPublico,
} from "./cacheRpcPublica.ts";
import { consultarContadorProPublico } from "./contadorProNube.ts";
import type { ContadorPro } from "./contadorPro.ts";

/**
 * Lectura del contador público desde el servidor.
 *
 * Usa la anon key y la RPC `contador_pro_publico()` (SECURITY DEFINER). Si la
 * migración no está aplicada, la RPC no existe o falla la red, devuelve `null`
 * para que la landing no invente números.
 *
 * Caché de 5 minutos, igual que los planes: el contador puede atrasarse unos
 * minutos, pero no golpea Supabase en cada visita.
 */
export async function leerContadorPro(): Promise<ContadorPro | null> {
  try {
    const resultado = await conTimeoutPublico(consultarContadorProPublico());
    return resultado.ok ? (resultado.contador ?? null) : null;
  } catch {
    return null;
  }
}

export const cargarContadorPro = unstable_cache(
  leerContadorPro,
  ["landing-contador-pro"],
  {
    revalidate: 300,
    tags: ["landing-contador-pro"],
  },
);
