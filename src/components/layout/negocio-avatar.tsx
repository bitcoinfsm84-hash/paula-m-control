"use client";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { inicialesNegocio } from "@/lib/catalogo";
import { cn } from "@/lib/utils";

interface NegocioAvatarProps {
  size?: number;
  className?: string;
}

/**
 * Identidad visual del negocio (Fase 5).
 *
 * Usa `negocios.logo_url` cuando existe; si no, las iniciales del NOMBRE DEL
 * NEGOCIO. Nunca la foto del perfil de quien inició sesión: la cabecera es del
 * negocio, no de la empleada o revendedora.
 */
export function NegocioAvatar({ size = 32, className }: NegocioAvatarProps) {
  const { negocio } = useAcceso();
  const nombre = negocio.nombre?.trim() || "Paula M control";

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-surface-2 font-display font-semibold text-ink-2",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.34)),
      }}
      aria-hidden="true"
    >
      {negocio.logoUrl ? (
        <img
          src={negocio.logoUrl}
          alt=""
          className="h-full w-full object-cover"
        />
      ) : (
        inicialesNegocio(nombre)
      )}
    </span>
  );
}
