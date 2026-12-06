"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, LogOut, UserRound } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { cerrarSesionCompleta } from "@/lib/sesionSalida";
import { cn } from "@/lib/utils";
import { NegocioAvatar } from "./negocio-avatar";

/** Botón de identidad del negocio con menú de cuenta para móvil y escritorio. */
export function ProfileButton() {
  const { acceso, negocio } = useAcceso();
  const [abierto, setAbierto] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);

  const cerrar = useCallback(() => setAbierto(false), []);

  useEffect(() => {
    if (!abierto) return;

    const alClicFuera = (evento: MouseEvent) => {
      if (!contenedor.current?.contains(evento.target as Node)) cerrar();
    };
    const alEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") cerrar();
    };

    document.addEventListener("mousedown", alClicFuera);
    document.addEventListener("keydown", alEscape);
    return () => {
      document.removeEventListener("mousedown", alClicFuera);
      document.removeEventListener("keydown", alEscape);
    };
  }, [abierto, cerrar]);

  const salir = async () => {
    if (saliendo) return;
    setSaliendo(true);
    try {
      await cerrarSesionCompleta();
    } catch {
      setSaliendo(false);
    }
  };

  return (
    <div ref={contenedor} className="relative">
      <button
        type="button"
        onClick={() => setAbierto((previo) => !previo)}
        aria-label="Abrir menú de cuenta"
        aria-expanded={abierto}
        aria-haspopup="menu"
        aria-controls="menu-cuenta"
        className="focus-ring inline-flex h-11 w-11 items-center justify-center rounded-full"
      >
        <NegocioAvatar size={30} />
      </button>

      {abierto ? (
        <div
          id="menu-cuenta"
          role="menu"
          aria-label="Cuenta"
          className="absolute right-0 top-[calc(100%+0.5rem)] z-[80] w-60 overflow-hidden rounded-xl border border-line bg-surface p-1.5 shadow-xl"
        >
          <div className="border-b border-line px-3 pb-2.5 pt-1.5">
            <p className="truncate text-sm font-semibold text-ink">
              {acceso?.nombre?.trim() || negocio.nombre?.trim() || "Mi cuenta"}
            </p>
            <p className="truncate text-xs text-ink-3">
              {acceso?.email ?? "Sesión iniciada"}
            </p>
          </div>

          <Link
            href="/perfil"
            role="menuitem"
            onClick={cerrar}
            className="focus-ring flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
          >
            <UserRound aria-hidden="true" className="h-4 w-4 text-ink-3" />
            Mi perfil
          </Link>

          <button
            type="button"
            role="menuitem"
            onClick={() => void salir()}
            disabled={saliendo}
            className={cn(
              "focus-ring flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft/50 disabled:opacity-60",
            )}
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            {saliendo ? "Cerrando sesión…" : "Cerrar sesión"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Botón de cierre de sesión visible en el riel de escritorio. */
export function RailLogoutButton() {
  const [saliendo, setSaliendo] = useState(false);

  const salir = async () => {
    if (saliendo) return;
    setSaliendo(true);
    try {
      await cerrarSesionCompleta();
    } catch {
      setSaliendo(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void salir()}
      disabled={saliendo}
      className="focus-ring flex min-h-[40px] w-full items-center gap-2 rounded-md px-1.5 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft/50 disabled:opacity-60"
    >
      <LogOut aria-hidden="true" className="h-4 w-4 shrink-0" />
      {saliendo ? "Cerrando sesión…" : "Cerrar sesión"}
    </button>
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
