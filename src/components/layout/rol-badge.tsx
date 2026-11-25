"use client";

import { Badge, type BadgeTone } from "@/components/ui/badge";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { useGeneroRol } from "@/hooks/useGeneroRol";
import {
  etiquetaRolGenero,
  resolverGenero,
  type RolConGenero,
} from "@/lib/rolGenero";
import { cn } from "@/lib/utils";

function tonoRol(rol: string): BadgeTone {
  if (rol === "admin") return "accent";
  if (rol === "revendedor") return "amber";
  return "neutral";
}

/** Rol efectivo siempre visible en la shell privada. */
export function RolBadge({ className }: { className?: string }) {
  const { rol, cargando, acceso } = useAcceso();
  const { genero } = useGeneroRol();
  if (!rol) return null;

  const etiqueta = etiquetaRolGenero(
    rol as RolConGenero,
    resolverGenero(genero, acceso?.nombre),
  );

  return (
    <Badge
      tone={tonoRol(rol)}
      className={cn("shrink-0", cargando && "opacity-80", className)}
      title={`Sesión actual: ${etiqueta}`}
    >
      {etiqueta}
    </Badge>
  );
}
