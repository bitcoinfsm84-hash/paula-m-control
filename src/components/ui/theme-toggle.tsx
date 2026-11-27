"use client";

import * as React from "react";
import { Check, Moon, Sun } from "lucide-react";

import {
  PALETAS,
  TEMA_COLOR_DEFAULT,
  migrarIdPaleta,
  tokensDesdePaleta,
  type FamiliaPaleta,
  type SemillaPaleta,
  type TemaColor,
} from "@/lib/paletas";
import { cn } from "@/lib/utils";

export type TemaPreferencia = "light" | "dark" | "system";
export type TemaResuelto = "light" | "dark";

export type { TemaColor };

/**
 * Opción del selector de paleta.
 *
 * Los colores no se escriben acá: se derivan de `src/lib/paletas.ts`, que es la
 * fuente única y la que garantiza contraste AA en Día y Noche.
 */
export interface TemaColorOption {
  id: TemaColor;
  label: string;
  description: string;
  familia: FamiliaPaleta;
  /** Paradas del degradé, sólo en paletas de familia "gradiente". */
  gradientes?: readonly [string, string, string, string];
  /** Color de papel de la variante clara. */
  paper: string;
  /** Color de papel de la variante oscura. */
  paperDark: string;
  /** Acento de la variante clara. */
  accent: string;
  /** Acento de la variante oscura. */
  accentDark: string;
  /** Color de la barra del navegador en modo claro. */
  metaColor: string;
  /** Color de la barra del navegador en modo oscuro. */
  metaColorDark: string;
}

function opcionDe(paleta: SemillaPaleta): TemaColorOption {
  const dia = tokensDesdePaleta(paleta, "dia");
  const noche = tokensDesdePaleta(paleta, "noche");
  return {
    id: paleta.id,
    label: paleta.label,
    description: paleta.descripcion,
    familia: paleta.familia,
    gradientes: paleta.gradientes,
    paper: dia.paper,
    paperDark: noche.paper,
    accent: dia.accent,
    accentDark: noche.accent,
    metaColor: dia.accent,
    metaColorDark: noche.paper,
  };
}

export const TEMAS_COLOR: ReadonlyArray<TemaColorOption> =
  PALETAS.map(opcionDe);

export { TEMA_COLOR_DEFAULT };

const FAMILIAS: ReadonlyArray<{ id: FamiliaPaleta; label: string }> = [
  { id: "clasica", label: "Clásicas" },
  { id: "estructurada", label: "Vivaces" },
  { id: "gradiente", label: "Gradiente" },
];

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
  return migrarIdPaleta(value) !== null;
}

function leerTemaColor(): TemaColor {
  try {
    const stored = window.localStorage.getItem(COLOR_STORAGE_KEY);
    const migrado = migrarIdPaleta(stored);
    if (migrado) {
      // Normaliza en el dispositivo los ids viejos (`cielo`, `ambar`, `grafito`).
      if (migrado !== stored) {
        window.localStorage.setItem(COLOR_STORAGE_KEY, migrado);
      }
      return migrado;
    }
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

function aplicarTemaColor(tema: TemaColor, resuelto: TemaResuelto) {
  document.documentElement.dataset.tema = tema;
  const opcion = TEMAS_COLOR.find((item) => item.id === tema);
  if (opcion) {
    const color =
      resuelto === "dark" ? opcion.metaColorDark : opcion.metaColor;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", color);
  }
}

export interface UseThemeResult {
  /** Preferencia guardada: "light" | "dark" | "system". */
  theme: TemaPreferencia;
  /** Tema realmente aplicado en <html>. */
  resolvedTheme: TemaResuelto;
  setTheme: (theme: TemaPreferencia) => void;
  toggleTheme: () => void;
  /** Paleta de color elegida para toda la app. */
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
      aplicarTemaColor(color, resuelto);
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
    aplicarTemaColor(leerTemaColor(), resuelto);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
  }, []);

  const setColorTheme = React.useCallback((next: TemaColor) => {
    try {
      window.localStorage.setItem(COLOR_STORAGE_KEY, next);
    } catch {
      // sin persistencia: el color igual se aplica en esta sesión
    }
    setColorThemeState(next);
    aplicarTemaColor(next, resolverTema(leerPreferencia()));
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
        "focus-ring relative z-50 inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-3",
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
 * Selector de paleta global. No cambia el modo claro/oscuro: solo el papel y el
 * acento de toda la app (y de los comprobantes que se generen después).
 * Usa radiogroup/radio para que sea navegable por teclado y lectores de pantalla.
 *
 * Las opciones salen de `src/lib/paletas.ts`: agregar una paleta ahí y correr
 * `npm run paletas:css` la deja disponible acá sin tocar este archivo.
 */
export function ThemeColorPicker({ className }: ThemeColorPickerProps) {
  const { colorTheme, setColorTheme, resolvedTheme } = useTheme();
  const esOscuro = resolvedTheme === "dark";

  return (
    <div
      role="radiogroup"
      aria-label="Tema de color"
      className={cn("space-y-4", className)}
    >
      {FAMILIAS.map((familia) => {
        const opciones = TEMAS_COLOR.filter(
          (tema) => tema.familia === familia.id,
        );
        if (opciones.length === 0) return null;

        return (
          <div key={familia.id}>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <p className="eyebrow">{familia.label}</p>
              <span className="tabular text-[11px] text-ink-3">
                {opciones.length}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {opciones.map((tema) => {
                const activo = tema.id === colorTheme;
                const accent = esOscuro ? tema.accentDark : tema.accent;
                /** Muestra real: Día a la izquierda, Noche a la derecha. */
                const muestra = tema.gradientes
                  ? `linear-gradient(135deg, ${tema.gradientes.join(", ")})`
                  : `linear-gradient(to right, ${tema.paper} 0 50%, ${tema.paperDark} 50% 100%)`;

                return (
                  <button
                    key={tema.id}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    aria-label={`${tema.label}. ${tema.description}`}
                    title={tema.description}
                    onClick={() => setColorTheme(tema.id)}
                    className={cn(
                      "focus-ring relative flex min-h-[68px] flex-col items-center justify-start gap-1.5 rounded-md border px-1 py-2 transition-colors duration-[var(--dur)] ease-paper",
                      activo
                        ? "border-accent bg-accent-soft/60"
                        : "border-line bg-surface hover:bg-surface-2/70",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border",
                        activo ? "border-accent/60" : "border-line",
                      )}
                      style={{ backgroundImage: muestra }}
                    >
                      {tema.gradientes ? null : (
                        <span
                          className="h-3 w-3 rounded-full ring-1 ring-black/10"
                          style={{ backgroundColor: accent }}
                        />
                      )}
                    </span>

                    <span
                      className={cn(
                        "w-full truncate text-center text-[11px] leading-tight",
                        activo ? "font-semibold text-accent" : "text-ink-2",
                      )}
                    >
                      {tema.label}
                    </span>

                    {activo ? (
                      <Check
                        aria-hidden="true"
                        className="absolute right-1 top-1 h-3.5 w-3.5 rounded-full bg-surface text-accent"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      <p className="text-[11px] leading-relaxed text-ink-3">
        Cada paleta incluye Día y Noche. La muestra se parte al medio: papel
        claro a la izquierda, noche a la derecha. Se guarda en este dispositivo.
      </p>
    </div>
  );
}
