"use client";

import * as React from "react";
import { FlaskConical } from "lucide-react";

import { cn } from "@/lib/utils";
import type { MetricasSaas } from "@/lib/metricasNube";

export const DEMO_METRICAS: MetricasSaas = {
  // Coherente con el tarifario de la Fase 73 (ARS) y con el desglose por plan.
  mrrUsd: 4_000_000,
  negociosTotal: 60,
  negociosActivos: 50,
  negociosTrial: 10,
  negociosVencidos: 9,
  ventasTotal: 1240,
  clientesTotal: 890,
  productosTotal: 320,
  planes: [
    { nombre: "Emprendedor", precioUsd: 50000, negocios: 25, mrrUsd: 1_250_000 },
    { nombre: "Equipo", precioUsd: 100000, negocios: 20, mrrUsd: 2_000_000 },
    { nombre: "Mayorista", precioUsd: 150000, negocios: 5, mrrUsd: 750_000 },
  ],
};

interface DemoContextValue {
  demo: boolean;
  toggle: () => void;
}

const DemoContext = React.createContext<DemoContextValue | null>(null);

export function SuperadminDemoProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [demo, setDemo] = React.useState(false);

  React.useEffect(() => {
    try {
      setDemo(window.localStorage.getItem("pm.sa.demo") === "1");
    } catch {
      /* almacenamiento bloqueado */
    }
  }, []);

  const toggle = React.useCallback(() => {
    setDemo((actual) => {
      const siguiente = !actual;
      try {
        window.localStorage.setItem("pm.sa.demo", siguiente ? "1" : "0");
      } catch {
        /* almacenamiento bloqueado */
      }
      return siguiente;
    });
  }, []);

  return (
    <DemoContext.Provider value={{ demo, toggle }}>
      {children}
    </DemoContext.Provider>
  );
}

export function useSuperadminDemo(): DemoContextValue {
  const contexto = React.useContext(DemoContext);
  if (!contexto) {
    throw new Error("useSuperadminDemo debe usarse dentro de SuperadminDemoProvider");
  }
  return contexto;
}

export function SuperadminDemoToggle({ className }: { className?: string }) {
  const { demo, toggle } = useSuperadminDemo();

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={demo}
      className={cn(
        "focus-ring inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition",
        demo
          ? "border-amber/40 bg-amber-soft text-amber"
          : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
        className,
      )}
      title={demo ? "Desactivar datos de demo" : "Activar datos de demo para inversores"}
    >
      <FlaskConical aria-hidden="true" className="h-4 w-4" />
      {demo ? "Demo activo" : "Modo Demo"}
    </button>
  );
}
