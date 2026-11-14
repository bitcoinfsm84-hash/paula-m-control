"use client";

import { useEffect } from "react";

import { useToast } from "@/components/ui/toast";
import { MIGRACION_PENDIENTE_KEY } from "@/lib/session";

/**
 * Avisa una sola vez que los datos cargados antes de iniciar sesión (el modo
 * invitado del dispositivo) se importaron a la cuenta de Google.
 *
 * `SessionGuard` deja el aviso en localStorage justo antes de recargar; acá se
 * lee después de la recarga y se borra para no repetirlo.
 */
export function MigrationNotice() {
  const { toast } = useToast();

  useEffect(() => {
    let crudo: string | null = null;
    try {
      crudo = window.localStorage.getItem(MIGRACION_PENDIENTE_KEY);
      if (crudo) window.localStorage.removeItem(MIGRACION_PENDIENTE_KEY);
    } catch {
      return;
    }

    if (!crudo) return;

    let migrados = 0;
    try {
      const datos = JSON.parse(crudo) as { migrados?: number };
      migrados = Number(datos.migrados ?? 0);
    } catch {
      migrados = 0;
    }

    if (!Number.isFinite(migrados) || migrados <= 0) return;

    toast({
      title: "Tus datos ya están en tu cuenta",
      description: `Importamos ${migrados} ${
        migrados === 1 ? "registro" : "registros"
      } que estaban en este dispositivo y los estamos subiendo a la nube.`,
      tone: "success",
    });
  }, [toast]);

  return null;
}
