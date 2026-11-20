"use client";

import { RotateCcw } from "lucide-react";

import { BrandMark } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";

/**
 * Error de carga del catálogo público (Fase 45).
 *
 * Antes cualquier fallo de la RPC (columnas sin aplicar, red caída, Supabase
 * sin configurar) terminaba en el 404 "Este catálogo no existe", que mentía:
 * el link estaba bien y el negocio existía. Acá se muestra un error honesto y
 * la clienta puede reintentar sin pedir un link nuevo.
 *
 * Es un componente de cliente sólo por el botón de reintento (recarga la misma
 * URL). No muestra detalles técnicos: esos quedan en los logs del servidor.
 */
export function ErrorCatalogo() {
  return (
    <div className="flex min-h-[62vh] flex-col items-center justify-center py-10 text-center sm:py-14">
      <div className="flex items-center gap-2 text-ink-3">
        <BrandMark className="h-5 w-5 text-ink-3" />
        <span className="font-display text-sm font-semibold tracking-tight text-ink-2">
          Paula M control
        </span>
      </div>

      <p className="eyebrow mt-8">Catálogo</p>
      <h1 className="mt-3 max-w-xl font-display text-display-sm text-ink">
        No pudimos cargar el catálogo
      </h1>
      <p className="mt-3 max-w-md text-sm text-ink-2">
        Parece un problema momentáneo de conexión. Probá de nuevo en unos
        segundos; el link que te compartieron sigue siendo válido.
      </p>

      <div className="mt-7">
        <Button
          onClick={() => {
            window.location.reload();
          }}
          className="gap-2"
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          Reintentar
        </Button>
      </div>

      <p className="mt-6 max-w-sm text-xs text-ink-3">
        Si sos la dueña del catálogo y el problema sigue, revisá que las
        migraciones de Supabase estén aplicadas.
      </p>
    </div>
  );
}
