"use client";

import { useEffect, useRef } from "react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { vincularSolicitudPendiente } from "@/lib/solicitudAccesoNube";

/**
 * Vincula el lead de la landing con la cuenta al entrar (Fase 88).
 *
 * Una sola RPC por dispositivo: si el formulario guardó un `idNube`, se marca
 * la solicitud como convertida y se limpia el borrador. Best-effort: si falla
 * o no hay lead, no muestra nada y no repite en la misma sesión.
 */
export function EnlaceLead() {
  const { acceso, cargando } = useAcceso();
  const intentado = useRef(false);

  useEffect(() => {
    if (cargando || !acceso?.userId || intentado.current) return;
    intentado.current = true;

    const clave = `pm.lead.link.${acceso.userId}`;
    try {
      if (window.sessionStorage.getItem(clave)) return;
    } catch {
      /* storage bloqueado: se intenta igual */
    }

    void vincularSolicitudPendiente().then((ok) => {
      if (!ok) return;
      try {
        window.sessionStorage.setItem(clave, "1");
      } catch {
        /* storage bloqueado */
      }
    });
  }, [acceso?.userId, cargando]);

  return null;
}
