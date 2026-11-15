"use client";

import { useCallback, useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";

import { db } from "@/db/dexie";
import { detectarNotificaciones } from "@/lib/notificaciones";
import type { Notificacion } from "@/types/models";

/** Cada cuánto se vuelve a barrer la cartera y el stock. */
const INTERVALO_MS = 60_000;

/** Avisos ordenados: primero los no leídos y después los más recientes. */
export function useNotificaciones(): Notificacion[] | undefined {
  return useLiveQuery(async () => {
    const filas = await db.notificaciones.toArray();

    return filas.sort((a, b) => {
      const leidaA = a.leida_en ? 1 : 0;
      const leidaB = b.leida_en ? 1 : 0;
      if (leidaA !== leidaB) return leidaA - leidaB;
      return b.creada_en.localeCompare(a.creada_en);
    });
  }, []);
}

/** Cantidad de avisos sin leer (badge de la campanita). */
export function useNotificacionesSinLeer(): number {
  return (
    useLiveQuery(
      () => db.notificaciones.filter((aviso) => !aviso.leida_en).count(),
      [],
    ) ?? 0
  );
}

/**
 * Motor de la campanita: barre al entrar, cada minuto y al volver a la pestaña.
 * Es exclusivamente visual: no reproduce ningún sonido.
 */
export function useMotorNotificaciones(habilitado = true): void {
  const barrer = useCallback(() => {
    void detectarNotificaciones();
  }, []);

  useEffect(() => {
    if (!habilitado) return;
    barrer();
  }, [barrer, habilitado]);

  useEffect(() => {
    if (!habilitado) return;

    const intervalo = window.setInterval(barrer, INTERVALO_MS);

    const alVolver = () => {
      if (document.visibilityState === "visible") barrer();
    };

    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);

    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, [barrer, habilitado]);
}
