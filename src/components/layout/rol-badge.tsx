"use client";

import { Badge, type BadgeTone } from "@/components/ui/badge";
import { useAcceso } from "@/components/auth/AccesoProvider";
import { ETIQUETA_ROL } from "@/lib/accesoActual";
import { cn } from "@/lib/utils";

function tonoRol(rol: string): BadgeTone {
  if (rol === "admin") return "accent";
  if (rol === "revendedor") return "amber";
  return "neutral";
}

/** Rol efectivo siempre visible en la shell privada. */
export function RolBadge({ className }: { className?: string }) {
  const { rol, cargando } = useAcceso();
  if (!rol) return null;

  return (
    <Badge
      tone={tonoRol(rol)}
      className={cn("shrink-0", cargando && "opacity-80", className)}
      title={`Sesión actual: ${ETIQUETA_ROL[rol]}`}
    >
      {ETIQUETA_ROL[rol]}
    </Badge>
  );
}
