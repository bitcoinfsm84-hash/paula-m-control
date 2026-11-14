"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { NegocioAvatar } from "./negocio-avatar";

/** Botón de identidad del negocio para la cabecera móvil. */
export function ProfileButton() {
  return (
    <Link
      href="/perfil"
      aria-label="Mi perfil y datos del negocio"
      className="focus-ring inline-flex h-11 w-11 items-center justify-center rounded-full"
    >
      <NegocioAvatar size={30} />
    </Link>
  );
}

/** Bloque de cuenta del riel de escritorio. */
export function RailProfileLink() {
  const { negocio } = useAcceso();

  return (
    <Link
      href="/perfil"
      className="focus-ring flex items-center gap-2.5 rounded-md px-1.5 py-1.5 transition-colors duration-[var(--dur)] ease-paper hover:bg-surface-2/70"
    >
      <NegocioAvatar size={32} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">
          {negocio.nombre?.trim() || "Mi negocio"}
        </span>
        <span className="block truncate text-sm text-ink-2">
          Perfil y ajustes
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-3" />
    </Link>
  );
}
