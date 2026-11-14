"use client";

import * as React from "react";
import { useEffect, useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

import { useAcceso } from "./AccesoProvider";
import { SinPermiso } from "./SinPermiso";
import { Button } from "@/components/ui/button";
import {
  esRutaSuperadmin,
  rutaInicioPara,
  rutaPermitida,
} from "@/lib/navAcceso";

/**
 * Guard de navegación por rol, montado dentro de `AccesoProvider`.
 *
 * - Cuenta sin negocio: corta el render y muestra "Sin acceso" (no monta la
 *   pantalla protegida ni dispara sus datos).
 * - Superadmin: solo el panel de soporte (y perfil/legales). Cualquier ruta de
 *   negocio lo devuelve a `/superadmin`.
 * - Cualquier otro rol: el panel de soporte lo devuelve a su inicio.
 *
 * Las rutas que sí existen pero requieren un permiso puntual (por ejemplo
 * `/admin` para una empleada) las resuelve el guard de cada pantalla con
 * `SinPermiso`, para dar un mensaje claro en vez de un redirect silencioso.
 */
export function RutaPorRol({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const { acceso, cargando, estado, rol, error, refrescar } = useAcceso();

  const sinNegocio = estado === "sin-negocio";

  const destinoRedireccion = useMemo(() => {
    // Mientras se resuelve el acceso no redirigimos: la app es offline-first.
    if (cargando || sinNegocio || !rol) return null;

    if (rol === "superadmin") {
      return rutaPermitida(rol, pathname) ? null : rutaInicioPara(rol);
    }

    return esRutaSuperadmin(pathname) ? rutaInicioPara(rol) : null;
  }, [cargando, sinNegocio, rol, pathname]);

  useEffect(() => {
    if (destinoRedireccion) router.replace(destinoRedireccion);
  }, [destinoRedireccion, router]);

  if (sinNegocio) {
    return (
      <SinPermiso
        titulo="Sin acceso"
        motivo="Tu cuenta no está asociada a un negocio. Pedile a la dueña que te invite."
        mostrarInicio={false}
      />
    );
  }

  // Sin red y sin acceso cacheado no hay rol: mejor decir la verdad y ofrecer
  // reintentar que mostrar la libreta vacía como si no hubiera datos.
  if (!cargando && !acceso && estado === "error") {
    return (
      <div
        role="alert"
        className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-lg border border-line bg-surface px-6 py-10 text-center shadow-paper"
      >
        <h1 className="font-display text-h2 font-semibold text-ink">
          No pudimos verificar tu acceso
        </h1>
        <p className="text-sm text-ink-2">
          {error ??
            "Revisá tu conexión a internet y volvé a intentar. Tus datos siguen guardados en este dispositivo."}
        </p>
        <Button
          type="button"
          onClick={() => void refrescar()}
          className="mt-1"
        >
          Reintentar
        </Button>
      </div>
    );
  }

  if (destinoRedireccion) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 py-16 text-sm text-ink-2"
      >
        <LoaderCircle
          aria-hidden="true"
          className="h-4 w-4 animate-spin text-accent"
        />
        Te estamos llevando a tu inicio…
      </div>
    );
  }

  return <>{children}</>;
}
