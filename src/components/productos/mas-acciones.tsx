"use client";

import { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";

export function MasAcciones({ children }: { children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const alClic = (evento: MouseEvent) => {
      if (!contenedor.current?.contains(evento.target as Node)) {
        setAbierto(false);
      }
    };
    const alEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAbierto(false);
    };
    document.addEventListener("mousedown", alClic);
    document.addEventListener("keydown", alEscape);
    return () => {
      document.removeEventListener("mousedown", alClic);
      document.removeEventListener("keydown", alEscape);
    };
  }, [abierto]);

  return (
    <div ref={contenedor} className="relative w-full md:w-auto">
      <Button
        variant="outline"
        onClick={() => setAbierto((valor) => !valor)}
        aria-expanded={abierto}
        aria-haspopup="menu"
        className="w-full justify-center gap-2 md:w-auto"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        Más acciones
      </Button>

      {abierto ? (
        <div
          role="menu"
          aria-label="Más acciones del catálogo"
          className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-full min-w-[14rem] rounded-xl border border-line bg-surface p-1.5 shadow-xl sm:w-64"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
