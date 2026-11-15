"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";

import { cn } from "@/lib/utils";

const STORAGE_KEY = "pm.sa.theme";
type TemaSa = "light" | "dark";

interface TemaSaContextValue {
  tema: TemaSa;
  toggle: () => void;
}

const TemaSaContext = React.createContext<TemaSaContextValue | null>(null);

/**
 * Tema propio del Superadmin.
 *
 * No lee ni escribe la preferencia de la libreta de Paula (`cc-tema`). El
 * wrapper `[data-sa-tema]` redefine los tokens dentro de este panel, así el
 * resto de la app no se ve afectado.
 */
export function SuperadminThemeProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [tema, setTema] = React.useState<TemaSa>("dark");

  React.useEffect(() => {
    try {
      const guardado = window.localStorage.getItem(STORAGE_KEY);
      if (guardado === "light" || guardado === "dark") setTema(guardado);
    } catch {
      /* almacenamiento bloqueado */
    }
  }, []);

  const toggle = React.useCallback(() => {
    setTema((actual) => {
      const siguiente: TemaSa = actual === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(STORAGE_KEY, siguiente);
      } catch {
        /* almacenamiento bloqueado */
      }
      return siguiente;
    });
  }, []);

  return (
    <TemaSaContext.Provider value={{ tema, toggle }}>
      <div
        data-sa-tema={tema}
        className="sa-shell min-h-dvh bg-paper text-ink"
      >
        {children}
      </div>
    </TemaSaContext.Provider>
  );
}

export function useSuperadminTheme(): TemaSaContextValue {
  const contexto = React.useContext(TemaSaContext);
  if (!contexto) {
    throw new Error("useSuperadminTheme debe usarse dentro de SuperadminThemeProvider");
  }
  return contexto;
}

export function SuperadminThemeToggle({ className }: { className?: string }) {
  const { tema, toggle } = useSuperadminTheme();
  const oscuro = tema === "dark";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={oscuro ? "Cambiar a modo día" : "Cambiar a modo noche"}
      title={oscuro ? "Modo día" : "Modo noche"}
      className={cn(
        "focus-ring inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-ink-2 transition-colors hover:border-line-strong hover:text-ink",
        className,
      )}
    >
      {oscuro ? (
        <Sun aria-hidden="true" className="h-4 w-4" />
      ) : (
        <Moon aria-hidden="true" className="h-4 w-4" />
      )}
    </button>
  );
}
