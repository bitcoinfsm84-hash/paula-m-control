"use client";

import { useEffect, useState } from "react";

import {
  EVENTO_SYNC_AUTOMATICO,
  type EstadoSyncAutomatico,
} from "@/db/syncEngine";

/**
 * Estado efímero de la sincronización automática.
 * - `subiendo`: se está empujando la cola.
 * - `ok`: terminó bien; se muestra 2 segundos y vuelve a idle.
 */
export function useSyncAutomatico(): EstadoSyncAutomatico {
  const [estado, setEstado] = useState<EstadoSyncAutomatico>("idle");

  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const alCambiar = (evento: Event) => {
      const detalle = (evento as CustomEvent<{ estado?: EstadoSyncAutomatico }>)
        .detail;
      const nuevo = detalle?.estado;
      if (nuevo !== "idle" && nuevo !== "subiendo" && nuevo !== "ok") return;

      if (temporizador) clearTimeout(temporizador);
      setEstado(nuevo);

      if (nuevo === "ok") {
        temporizador = setTimeout(() => setEstado("idle"), 2000);
      }
    };

    window.addEventListener(EVENTO_SYNC_AUTOMATICO, alCambiar);
    return () => {
      window.removeEventListener(EVENTO_SYNC_AUTOMATICO, alCambiar);
      if (temporizador) clearTimeout(temporizador);
    };
  }, []);

  return estado;
}
