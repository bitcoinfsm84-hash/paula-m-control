"use client";

import { useEffect, useRef, useState } from "react";
import { CloudDownload, LoaderCircle } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { db } from "@/db/dexie";
import { sincronizarAhora } from "@/db/syncEngine";
import { isSupabaseConfigured } from "@/lib/supabase/client";

const CLAVE_PULL = "pm.pull.inicial.";

/**
 * Al entrar en un dispositivo nuevo o después de limpiar caché, IndexedDB
 * puede estar vacía. Sin este aviso la primera pantalla mostraría "0 clientes"
 * hasta que la sincronización terminara.
 *
 * Si no hay clientes/ventas locales y hay red, fuerza un pull único por sesión
 * y muestra un loader mientras llega la información.
 */
export function CargaInicialDatos() {
  const { acceso, cargando } = useAcceso();
  const [descargando, setDescargando] = useState(false);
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
    let temporizador: ReturnType<typeof setTimeout> | undefined;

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

      setDescargando(true);
      // La sincronización real sigue aunque el loader se oculte por timeout.
      temporizador = setTimeout(() => {
        if (montado.current) setDescargando(false);
      }, 12_000);

      try {
        await sincronizarAhora();
      } catch {
        // Sin red o error: la cola y el estado offline siguen funcionando.
      } finally {
        if (temporizador) clearTimeout(temporizador);
        if (activo && montado.current) setDescargando(false);
      }
    };

    void verificar();

    return () => {
      activo = false;
      if (temporizador) clearTimeout(temporizador);
    };
  }, [acceso?.userId, cargando]);

  if (!descargando) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[95] grid place-items-center bg-paper/85 px-4 backdrop-blur-sm"
    >
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl border border-line bg-surface px-6 py-5 text-center shadow-sheet">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent">
          <CloudDownload aria-hidden="true" className="h-5 w-5" />
        </span>
        <div>
          <p className="flex items-center justify-center gap-2 font-semibold text-ink">
            <LoaderCircle
              aria-hidden="true"
              className="h-4 w-4 animate-spin text-accent"
            />
            Descargando tus datos…
          </p>
          <p className="mt-1 text-sm text-ink-2">
            Estamos trayendo clientes y ventas de tu cuenta.
          </p>
        </div>
      </div>
    </div>
  );
}
