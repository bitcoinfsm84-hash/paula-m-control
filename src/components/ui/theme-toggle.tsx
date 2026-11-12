"use client";

import * as React from "react";
import { Check, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export type TemaPreferencia = "light" | "dark" | "system";
export type TemaResuelto = "light" | "dark";

/** Paletas de la libreta. El modo claro/oscuro es independiente del color. */
export type TemaColor =
  | "libreta"
  | "cielo"
  | "rose"
  | "bosque"
  | "ambar"
  | "grafito";

export interface TemaColorOption {
  id: TemaColor;
  label: string;
  description: string;
  /** Color de papel para el círculo de muestra. */
  paper: string;
  /** Color de acento para el círculo de muestra. */
  accent: string;
  /** Color de la barra del navegador. */
  metaColor: string;
}

export const TEMAS_COLOR: ReadonlyArray<TemaColorOption> = [
  {
    id: "libreta",
    label: "Libreta",
    description: "Papel cálido y verde tinta",
    paper: "#F4F1E9",
    accent: "#0C5C46",
    metaColor: "#0C5C46",
  },
  {
    id: "cielo",
    label: "Cielo",
    description: "Azul sereno y papel frío",
    paper: "#EAF0F7",
    accent: "#1D4ED8",
    metaColor: "#1D4ED8",
  },
  {
    id: "rose",
    label: "Rosé",
    description: "Rosa suave y tinta vino",
    paper: "#F9EFED",
    accent: "#9F1239",
    metaColor: "#9F1239",
  },
  {
    id: "bosque",
    label: "Bosque",
    description: "Verde oliva y papel vegetal",
    paper: "#EDF1E7",
    accent: "#3F6212",
    metaColor: "#3F6212",
  },
  {
    id: "ambar",
    label: "Ámbar",
    description: "Arena cálida y cobre",
    paper: "#F6EEE1",
    accent: "#92400E",
    metaColor: "#92400E",
  },
  {
    id: "grafito",
    label: "Grafito",
    description: "Monocromo, sobrio y neutro",
    paper: "#F1F1EE",
    accent: "#1F2937",
    metaColor: "#1F2937",
  },
];

export const TEMA_COLOR_DEFAULT: TemaColor = "libreta";

const STORAGE_KEY = "cc-tema";
const COLOR_STORAGE_KEY = "cc-tema-color";
const CHANGE_EVENT = "cc-tema-cambio";
const COLOR_CHANGE_EVENT = "cc-tema-color-cambio";

function leerPreferencia(): TemaPreferencia {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
  } catch {
    // almacenamiento no disponible (modo privado, permisos)
  }
  // Default "claro" definido en el contrato; "system" es una elección explícita.
  return "light";
}

function esTemaColor(value: string | null): value is TemaColor {
  return Boolean(value && TEMAS_COLOR.some((tema) => tema.id === value));
}

function leerTemaColor(): TemaColor {
  try {
    const stored = window.localStorage.getItem(COLOR_STORAGE_KEY);
    if (esTemaColor(stored)) return stored;
  } catch {
    // almacenamiento no disponible
  }
  return TEMA_COLOR_DEFAULT;
}

function prefiereOscuro(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

export function resolverTema(preferencia: TemaPreferencia): TemaResuelto {
  if (preferencia === "system") return prefiereOscuro() ? "dark" : "light";
  return preferencia;
}

function aplicarTema(resuelto: TemaResuelto) {
  document.documentElement.classList.toggle("dark", resuelto === "dark");
}

function aplicarTemaColor(tema: TemaColor) {
  document.documentElement.dataset.tema = tema;
  const opcion = TEMAS_COLOR.find((item) => item.id === tema);
  if (opcion) {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", opcion.metaColor);
  }
}

export interface UseThemeResult {
  /** Preferencia guardada: "light" | "dark" | "system". */
  theme: TemaPreferencia;
  /** Tema realmente aplicado en <html>. */
  resolvedTheme: TemaResuelto;
  setTheme: (theme: TemaPreferencia) => void;
  toggleTheme: () => void;
  /** Paleta de color elegida para la libreta. */
  colorTheme: TemaColor;
  setColorTheme: (tema: TemaColor) => void;
}

/**
 * Fuente única de verdad del tema.
 * Persiste en localStorage ("cc-tema" y "cc-tema-color"), aplica `.dark` y
 * `data-tema` en <html>, sigue `prefers-color-scheme` cuando la preferencia es
 * "system" y se mantiene en espejo entre componentes y pestañas.
 */
export function useTheme(): UseThemeResult {
  const [theme, setThemeState] = React.useState<TemaPreferencia>("light");
  const [resolvedTheme, setResolvedTheme] =
    React.useState<TemaResuelto>("light");
  const [colorTheme, setColorThemeState] =
    React.useState<TemaColor>(TEMA_COLOR_DEFAULT);

  React.useEffect(() => {
    const sync = () => {
      const preferencia = leerPreferencia();
      const resuelto = resolverTema(preferencia);
      const color = leerTemaColor();
      setThemeState(preferencia);
      setResolvedTheme(resuelto);
      setColorThemeState(color);
      aplicarTema(resuelto);
      aplicarTemaColor(color);
    };

    sync();

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onMediaChange = () => {
      if (leerPreferencia() === "system") sync();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === COLOR_STORAGE_KEY) sync();
    };

    media.addEventListener("change", onMediaChange);
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener(COLOR_CHANGE_EVENT, sync);
    window.addEventListener("storage", onStorage);

    return () => {
      media.removeEventListener("change", onMediaChange);
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener(COLOR_CHANGE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setTheme = React.useCallback((next: TemaPreferencia) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // sin persistencia: el tema igual se aplica en esta sesión
    }
    const resuelto = resolverTema(next);
    setThemeState(next);
    setResolvedTheme(resuelto);
    aplicarTema(resuelto);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
  }, []);

  const setColorTheme = React.useCallback((next: TemaColor) => {
    try {
      window.localStorage.setItem(COLOR_STORAGE_KEY, next);
    } catch {
      // sin persistencia: el color igual se aplica en esta sesión
    }
    setColorThemeState(next);
    aplicarTemaColor(next);
    window.dispatchEvent(
      new CustomEvent(COLOR_CHANGE_EVENT, { detail: next }),
    );
  }, []);

  const toggleTheme = React.useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  return {
    theme,
    resolvedTheme,
    setTheme,
    toggleTheme,
    colorTheme,
    setColorTheme,
  };
}

export interface ThemeToggleProps {
  className?: string;
}

/** Botón de icono (44×44) para alternar claro/oscuro. */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Tema oscuro"
      aria-pressed={isDark}
      title={isDark ? "Activar tema claro" : "Activar tema oscuro"}
      className={cn(
        "focus-ring inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-3",
        "transition-colors duration-[var(--dur)] ease-paper hover:bg-surface-2 hover:text-ink",
        className,
      )}
    >
      {isDark ? (
        <Sun aria-hidden="true" className="h-[18px] w-[18px]" />
      ) : (
        <Moon aria-hidden="true" className="h-[18px] w-[18px]" />
      )}
    </button>
  );
}

export interface ThemeColorPickerProps {
  className?: string;
}

/**
 * Selector de paleta. No cambia el modo claro/oscuro: solo el papel y el acento.
 * Usa radiogroup/radio para que sea navegable por teclado y lectores de pantalla.
 */
export function ThemeColorPicker({ className }: ThemeColorPickerProps) {
  const { colorTheme, setColorTheme } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Tema de color"
      className={cn(
        "grid grid-cols-2 gap-2 sm:grid-cols-3",
        className,
      )}
    >
      {TEMAS_COLOR.map((tema) => {
        const activo = tema.id === colorTheme;
        return (
          <button
            key={tema.id}
            type="button"
            role="radio"
            aria-checked={activo}
            onClick={() => setColorTheme(tema.id)}
            className={cn(
              "focus-ring flex min-h-[58px] items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors duration-[var(--dur)] ease-paper",
              activo
                ? "border-accent bg-accent-soft/60 ring-1 ring-accent"
                : "border-line bg-surface hover:bg-surface-2/70",
            )}
          >
            <span
              aria-hidden="true"
              className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line"
              style={{ backgroundColor: tema.paper }}
            >
              <span
                className="h-4 w-4 rounded-full"
                style={{ backgroundColor: tema.accent }}
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">
                {tema.label}
              </span>
              <span className="block truncate text-[11px] text-ink-2">
                {tema.description}
              </span>
            </span>
            {activo ? (
              <Check
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-accent"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
