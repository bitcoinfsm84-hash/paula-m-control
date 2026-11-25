"use client";

import { useCallback, useEffect, useState } from "react";

import {
  novedadesVacias,
  type NovedadesSuperadmin,
} from "@/lib/novedadesSuperadmin";
import { obtenerNovedadesSuperadmin } from "@/lib/novedadesSuperadminNube";

/**
 * Novedades del Superadmin (Fase 88) con caché de 5 min.
 *
 * - Una sola RPC por ventana de 5 min, compartida por el layout (badge) y la
 *   card del Overview.
 * - Sin realtime ni polling: se refresca al montar y con el botón manual.
 * - Se cachea en `sessionStorage` para no repetir la consulta al navegar.
 */

const CLAVE = "pm:sa:novedades.v1";
const TTL_MS = 5 * 60 * 1000;

interface CacheNovedades {
  guardadoEn: number;
  novedades: NovedadesSuperadmin;
}

let memo: CacheNovedades | null = null;

function leerCache(): CacheNovedades | null {
  if (memo && Date.now() - memo.guardadoEn < TTL_MS) return memo;
  if (typeof window === "undefined") return null;
  try {
    const crudo = window.sessionStorage.getItem(CLAVE);
    if (!crudo) return null;
    const datos = JSON.parse(crudo) as Partial<CacheNovedades>;
    const guardadoEn = Number(datos.guardadoEn);
    if (
      !Number.isFinite(guardadoEn) ||
      Date.now() - guardadoEn >= TTL_MS ||
      typeof datos.novedades !== "object" ||
      datos.novedades === null
    ) {
      return null;
    }
    memo = { guardadoEn, novedades: datos.novedades as NovedadesSuperadmin };
    return memo;
  } catch {
    return null;
  }
}

function guardarCache(novedades: NovedadesSuperadmin): void {
  memo = { guardadoEn: Date.now(), novedades };
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      CLAVE,
      JSON.stringify({ guardadoEn: memo.guardadoEn, novedades }),
    );
  } catch {
    /* storage bloqueado */
  }
}

export function useNovedadesSuperadmin(enabled = true): {
  novedades: NovedadesSuperadmin;
  cargando: boolean;
  error: string | null;
  refrescar: () => Promise<void>;
} {
  const [novedades, setNovedades] = useState<NovedadesSuperadmin>(() =>
    novedadesVacias(),
  );
  const [cargando, setCargando] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(
    async (forzar = false) => {
      if (!enabled) return;

      if (!forzar) {
        const cache = leerCache();
        if (cache) {
          setNovedades(cache.novedades);
          setCargando(false);
          return;
        }
      }

      setCargando(true);
      const resultado = await obtenerNovedadesSuperadmin(7);
      setCargando(false);

      if (!resultado.ok) {
        setError(resultado.error ?? "No pudimos leer las novedades.");
        return;
      }

      setError(null);
      setNovedades(resultado.novedades);
      guardarCache(resultado.novedades);
    },
    [enabled],
  );

  useEffect(() => {
    if (!enabled) {
      setCargando(false);
      return;
    }
    void cargar();
  }, [enabled, cargar]);

  return {
    novedades,
    cargando,
    error,
    refrescar: () => cargar(true),
  };
}
