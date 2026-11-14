"use client";

import { useCallback, useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";

import { db } from "@/db/dexie";
import {
  SONIDO_KEY,
  desbloquearAudio,
  detectarNotificaciones,
  guardarSonido,
  reproducirAviso,
} from "@/lib/notificaciones";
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
 * Preferencia de sonido, compartida entre todas las instancias.
 * Sale de `settings`, así el toggle de la campanita y el motor no se desincronizan.
 */
export function useSonidoNotificaciones(): {
  activo: boolean;
  cargando: boolean;
  cambiar: (valor: boolean) => Promise<void>;
} {
  const fila = useLiveQuery(() => db.settings.get(SONIDO_KEY), []);

  const cambiar = useCallback(async (valor: boolean) => {
    if (valor) desbloquearAudio();
    await guardarSonido(valor);
  }, []);

  return {
    activo: fila ? fila.value !== "off" : true,
    cargando: fila === undefined,
    cambiar,
  };
}

/**
 * Motor de la campanita: barre al entrar, cada minuto y al volver a la pestaña.
 * Suena solo cuando aparece un aviso nuevo (no en la carga inicial ni al marcar
 * como leído).
 */
export function useMotorNotificaciones(habilitado = true): void {
  const sinLeer = useNotificacionesSinLeer();
  const { activo } = useSonidoNotificaciones();
  const previo = useRef<number | null>(null);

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
    const alTocar = () => desbloquearAudio();

    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    window.addEventListener("pointerdown", alTocar, { once: true });
    window.addEventListener("keydown", alTocar, { once: true });

    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
      window.removeEventListener("pointerdown", alTocar);
      window.removeEventListener("keydown", alTocar);
    };
  }, [barrer, habilitado]);

  useEffect(() => {
    if (!habilitado) return;

    // Primer valor: solo se memoriza, para no sonar al abrir la app.
    if (previo.current === null) {
      previo.current = sinLeer;
      return;
    }

    if (sinLeer > previo.current && activo) void reproducirAviso();
    previo.current = sinLeer;
  }, [sinLeer, activo, habilitado]);
}
