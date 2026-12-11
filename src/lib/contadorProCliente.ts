"use client";

import { getSupabasePublico } from "@/lib/supabase/publico";

import { conTimeoutPublico } from "./cacheRpcPublica.ts";
import { normalizarContador, type ContadorPro } from "./contadorPro.ts";

/**
 * Contador público desde el navegador (pantalla de contratación).
 *
 * Misma RPC anónima que la landing, con caché de 60 s y timeout corto. Si la
 * RPC no existe o falla, devuelve `null` y la UI usa el precio de lista.
 */

const CACHE_TTL_MS = 60_000;

let cache: { vence: number; valor: ContadorPro | null } | null = null;
let enCurso: Promise<ContadorPro | null> | null = null;

async function consultar(): Promise<ContadorPro | null> {
  const cliente = getSupabasePublico();
  if (!cliente) return null;

  try {
    const { data, error } = await conTimeoutPublico(
      cliente.rpc("contador_pro_publico"),
    );
    if (error) return null;
    return normalizarContador(data);
  } catch {
    return null;
  }
}

export async function leerContadorProCliente(): Promise<ContadorPro | null> {
  if (cache && Date.now() < cache.vence) return cache.valor;
  if (enCurso) return enCurso;

  enCurso = consultar()
    .then((valor) => {
      cache = { vence: Date.now() + CACHE_TTL_MS, valor };
      return valor;
    })
    .finally(() => {
      enCurso = null;
    });

  return enCurso;
}

/** Limpia la caché (tests o cambio de sesión). */
export function olvidarContadorProCliente(): void {
  cache = null;
  enCurso = null;
}
