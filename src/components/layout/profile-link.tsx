"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { useSettings } from "@/hooks/useData";
import { initials } from "@/lib/format";

function AvatarPerfil({ tamano = 32 }: { tamano?: number }) {
  const { settings } = useSettings();
  const nombre = settings.perfilNombre || settings.negocioNombre || "Mi perfil";

  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-surface-2 font-display font-semibold text-ink-2"
      style={{ width: tamano, height: tamano, fontSize: Math.max(10, Math.round(tamano * 0.34)) }}
      aria-hidden="true"
    >
      {settings.perfilFoto ? (
        <img
          src={settings.perfilFoto}
          alt=""
          className="h-full w-full object-cover"
        />
      ) : (
        initials(nombre)
      )}
    </span>
  );
}

/** Botón de perfil para la cabecera móvil. */
export function ProfileButton() {
  return (
    <Link
      href="/perfil"
      aria-label="Mi perfil"
      className="focus-ring inline-flex h-11 w-11 items-center justify-center rounded-full"
    >
      <AvatarPerfil tamano={30} />
    </Link>
  );
}

/** Bloque de cuenta del riel de escritorio. */
export function RailProfileLink() {
  return (
    <Link
      href="/perfil"
      className="focus-ring flex items-center gap-2.5 rounded-md px-1.5 py-1.5 transition-colors duration-[var(--dur)] ease-paper hover:bg-surface-2/70"
    >
      <AvatarPerfil tamano={32} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">Mi perfil</span>
        <span className="block truncate text-sm text-ink-2">Foto y datos personales</span>
      </span>
      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-3" />
    </Link>
  );
}
