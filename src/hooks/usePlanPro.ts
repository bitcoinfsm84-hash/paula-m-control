"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  consultarPlanProActual,
  type ResultadoPlanProNube,
} from "@/lib/planProNube";
import type { PlanProDatos } from "@/lib/planProDatos";

/**
 * Datos del Plan Pro del negocio activo.
 *
 * Se refresca cuando cambia el negocio o cuando la suscripción se vuelve a
 * consultar (`suscripcion.consultadoEn`), así después de un pago o una baja
 * la tarjeta no queda con datos viejos. Si la Fase 1 no está aplicada,
 * devuelve `sinSql: true` y la UI oculta la tarjeta.
 */
export function usePlanPro(
  negocioId: string | null | undefined,
  refreshKey?: string | null,
): {
  datos: PlanProDatos | null;
  cargando: boolean;
  error: string | null;
  sinSql: boolean;
  recargar: () => Promise<void>;
} {
  const [resultado, setResultado] = useState<ResultadoPlanProNube | null>(null);
  const [cargando, setCargando] = useState(false);
  const solicitud = useRef(0);

  const cargar = useCallback(async () => {
    if (!negocioId) {
      setResultado({ ok: true });
      setCargando(false);
      return;
    }

    const actual = ++solicitud.current;
    setCargando(true);
    const nuevo = await consultarPlanProActual(negocioId);
    if (actual !== solicitud.current) return;
    setResultado(nuevo);
    setCargando(false);
  }, [negocioId]);

  useEffect(() => {
    void cargar();
  }, [cargar, refreshKey]);

  return {
    datos: resultado?.ok ? (resultado.datos ?? null) : null,
    cargando,
    error: resultado?.ok ? null : (resultado?.error ?? null),
    sinSql: resultado?.motivo === "sin_sql",
    recargar: cargar,
  };
}
