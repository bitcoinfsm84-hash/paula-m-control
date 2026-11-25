"use client";

import { useEffect, useState } from "react";

import {
  cotizacionFallback,
  type Cotizacion,
} from "@/lib/cotizacion";
import {
  cotizacionEnMemoria,
  obtenerCotizacionBlue,
} from "@/lib/cotizacionNube";

/**
 * Hook de la cotización blue + tasas LATAM (Fase 86/87).
 *
 * Arranca siempre con el fallback (mismo valor en servidor y cliente, sin
 * mismatch de hidratación) y actualiza después de montar. La caché de 60 min
 * vive en `localStorage` y el edge cachea la respuesta: no suma Egress por
 * visita.
 */
export function useCotizacionBlue(): {
  cotizacion: Cotizacion;
  cargando: boolean;
} {
  const [cotizacion, setCotizacion] = useState<Cotizacion>(() =>
    cotizacionFallback(),
  );
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let activo = true;

    const enMemoria = cotizacionEnMemoria();
    if (enMemoria) {
      setCotizacion(enMemoria);
      setCargando(false);
      return () => {
        activo = false;
      };
    }

    void obtenerCotizacionBlue().then((siguiente) => {
      if (!activo) return;
      setCotizacion(siguiente);
      setCargando(false);
    });

    return () => {
      activo = false;
    };
  }, []);

  return { cotizacion, cargando };
}
