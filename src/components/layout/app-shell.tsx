import * as React from "react";
import { AppHeader } from "./app-header";
import { BottomNav } from "./bottom-nav";
import { RailNav } from "./rail-nav";

export interface AppShellProps {
  children: React.ReactNode;
}

/**
 * Shell responsivo de CrediControl.
 * Móvil: cabecera compacta sticky + contenido en una columna + barra inferior.
 * Escritorio (≥lg): riel fijo de 248px + main centrado de 1200px con padding 32.
 * El `<main>` lo provee el shell: las pantallas nunca declaran sus propios
 * contenedores de ancho ni barras de navegación.
 */
export function AppShell({ children }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-paper">
      <a
        href="#contenido"
        className="fixed left-4 top-4 z-[80] -translate-y-24 rounded-md bg-accent px-4 py-3 text-sm font-semibold text-surface shadow-sheet transition-transform duration-[var(--dur)] ease-paper focus:translate-y-0 focus-ring"
      >
        Saltar al contenido
      </a>

      <RailNav />

      <div className="flex min-h-dvh flex-col lg:pl-[248px]">
        <AppHeader className="lg:hidden" />

        <main
          id="contenido"
          className="mx-auto w-full max-w-content flex-1 px-3 pb-24 pt-4 sm:px-4 lg:px-6 lg:pb-8 lg:pt-6 safe-b"
        >
          {children}
        </main>
      </div>

      <BottomNav />
    </div>
  );
}
