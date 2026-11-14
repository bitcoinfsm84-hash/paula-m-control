"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { detectarNotificaciones } from "@/lib/notificaciones";
import { useMotorNotificaciones } from "@/hooks/useNotificaciones";

/**
 * Motor headless del centro de notificaciones.
 *
 * Se monta una sola vez en el shell para que header y riel compartan estado.
 * Barre al entrar, cada minuto, al volver a la pestaña y al cambiar de pantalla
 * (así un cobro o una venta nueva se reflejan sin esperar al minuto).
 */
export function MotorNotificaciones() {
  const pathname = usePathname();

  useMotorNotificaciones();

  useEffect(() => {
    void detectarNotificaciones();
  }, [pathname]);

  return null;
}
