"use client";

import * as React from "react";
import Link from "next/link";
import { Lock } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { finalizarSalida } from "@/lib/ingreso";
import { rutaInicioPara } from "@/lib/navAcceso";
import { cerrarSesion } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export interface SinPermisoProps {
  /** Título principal. Por defecto explica el bloqueo sin dramatizar. */
  titulo?: React.ReactNode;
  /** Motivo concreto (ej. "El balance y la caja son solo para la dueña"). */
  motivo?: React.ReactNode;
  /**
   * Muestra el botón para volver al inicio del rol. Se apaga cuando el inicio
   * tampoco es accesible (por ejemplo, una cuenta sin negocio).
   */
  mostrarInicio?: boolean;
  className?: string;
}

/**
 * Pantalla sobria de "no podés entrar acá".
 *
 * La usan los guards de `/admin` y `/superadmin`, y `RutaPorRol` para las
 * cuentas sin negocio. No monta ningún dato de la pantalla protegida.
 */
export function SinPermiso({
  titulo = "No tenés permiso para entrar acá",
  motivo = "Tu cuenta no puede ver esta sección de la libreta.",
  mostrarInicio = true,
  className,
}: SinPermisoProps) {
  const { rol } = useAcceso();
  const inicio = rutaInicioPara(rol);
  const textoInicio = rol === "superadmin" ? "Ir al panel" : "Volver al inicio";
  const [saliendo, setSaliendo] = React.useState(false);

  async function salir() {
    setSaliendo(true);
    try {
      await cerrarSesion();
    } catch {
      /* sin red igual cerramos la sesión local */
    }
    finalizarSalida();
  }

  return (
    <div
      role="alert"
      className={cn(
        "mx-auto flex w-full max-w-md flex-col items-center gap-4 rounded-lg border border-line bg-surface px-6 py-10 text-center shadow-paper",
        className,
      )}
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-md border border-line bg-surface-2 text-ink-3">
        <Lock aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
      </span>

      <div className="space-y-1.5">
        <h1 className="font-display text-h2 font-semibold text-ink">{titulo}</h1>
        <p className="text-sm text-ink-2">{motivo}</p>
      </div>

      {mostrarInicio ? (
        <Link
          href={inicio}
          className={cn(
            buttonVariants({ variant: "primary", size: "md" }),
            "mt-1",
          )}
        >
          {textoInicio}
        </Link>
      ) : (
        // Cuenta sin negocio (o con el rol equivocado): le damos salida para
        // poder entrar con otra cuenta de Google en vez de quedar atrapada.
        <button
          type="button"
          onClick={salir}
          disabled={saliendo}
          className={cn(
            buttonVariants({ variant: "outline", size: "md" }),
            "mt-1",
          )}
        >
          {saliendo ? "Saliendo…" : "Cerrar sesión"}
        </button>
      )}
    </div>
  );
}
