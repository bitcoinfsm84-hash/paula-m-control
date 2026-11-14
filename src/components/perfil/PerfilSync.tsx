"use client";

import { useEffect } from "react";

import { sincronizarPerfilNube } from "@/lib/perfilNube";

/**
 * Baja el perfil de la nube una vez por carga autenticada.
 * Si no hay sesión o columnas del perfil extendido, no hace nada.
 */
export function PerfilSync() {
  useEffect(() => {
    void sincronizarPerfilNube().catch(() => undefined);
  }, []);

  return null;
}
