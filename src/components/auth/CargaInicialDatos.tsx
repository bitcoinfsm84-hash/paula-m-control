"use client";

import { useEffect, useRef } from "react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { db } from "@/db/dexie";
import { sincronizarUnaVez } from "@/lib/backgroundSync";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useLoadingTracker } from "@/components/layout/GlobalLoading";

const CLAVE_PULL = "pm.pull.inicial.";

/**
 * Al entrar en un dispositivo nuevo o después de limpiar caché, IndexedDB
 * puede estar vacía. Sin este aviso la primera pantalla mostraría "0 clientes"
 * hasta que la sincronización terminara.
 *
 * Si no hay clientes/ventas locales y hay red, fuerza un pull único por sesión
 * y usa el indicador global de carga (solo logo, sin texto).
 */
export function CargaInicialDatos() {
  const { acceso, cargando } = useAcceso();
  const { startLoading, stopLoading } = useLoadingTracker("carga-inicial-datos");
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  useEffect(() => {
    if (cargando || !acceso?.userId || !isSupabaseConfigured()) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    let activo = true;
    let cargaIniciada = false;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const detenerCarga = () => {
      if (!cargaIniciada) return;
      cargaIniciada = false;
      if (temporizador) {
        clearTimeout(temporizador);
        temporizador = undefined;
      }
      stopLoading();
    };

    const verificar = async () => {
      const clave = `${CLAVE_PULL}${acceso.userId}`;
      try {
        if (window.sessionStorage.getItem(clave)) return;
      } catch {
        /* sessionStorage bloqueado: seguimos con el chequeo */
      }

      let clientes = 0;
      let ventas = 0;
      try {
        [clientes, ventas] = await Promise.all([
          db.clientes.count(),
          db.ventas.count(),
        ]);
      } catch {
        return;
      }

      // Ya hay datos locales: no hace falta bloquear la pantalla.
      if (clientes > 0 || ventas > 0 || !activo) return;

      try {
        window.sessionStorage.setItem(clave, "1");
      } catch {
        /* si no se puede marcar, igual intentamos una vez */
      }

      // El componente pudo desmontarse mientras se contaba IndexedDB.
      if (!activo) return;

      // Señalar carga global (solo logo)
      startLoading();
      cargaIniciada = true;
      // La sincronización real sigue aunque el loader se oculte por timeout.
      temporizador = setTimeout(() => {
        if (montado.current) detenerCarga();
      }, 12_000);

      try {
        await sincronizarUnaVez();
      } catch {
        // Sin red o error: la cola y el estado offline siguen funcionando.
      } finally {
        detenerCarga();
      }
    };

    void verificar();

    return () => {
      activo = false;
      detenerCarga();
    };
  }, [acceso?.userId, cargando, startLoading, stopLoading]);

  return null;
}