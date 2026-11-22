"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Moon, Sun } from "lucide-react";

import {
  MODO_CATALOGO_DEFAULT,
  normalizarModoCatalogo,
  normalizarTemaCatalogo,
  resolverModoCatalogo,
  type ModoCatalogo,
} from "@/lib/temaCatalogo";
import { cn } from "@/lib/utils";

const CLAVE_MODO = "pm:catalogo:modo:";

interface ModoCatalogoContextValue {
  modo: ModoCatalogo;
  alternar: () => void;
}

const ModoCatalogoContext = createContext<ModoCatalogoContextValue | null>(null);

function leerModoVisitante(slug: string): ModoCatalogo | null {
  if (typeof window === "undefined") return null;
  try {
    const valor = window.localStorage.getItem(`${CLAVE_MODO}${slug}`);
    return valor === "dia" || valor === "noche" ? valor : null;
  } catch {
    return null;
  }
}

function guardarModoVisitante(slug: string, modo: ModoCatalogo): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${CLAVE_MODO}${slug}`, modo);
  } catch {
    /* modo privado / storage bloqueado */
  }
}

/**
 * Tema del catálogo público.
 *
 * La dueña elige el modo por defecto; el visitante puede pisarlo sólo en su
 * navegador. La preferencia local no se envía ni modifica la configuración del
 * negocio. Además se neutraliza el `.dark` de la app privada para que un
 * catálogo en modo día no herede la noche de la libreta.
 */
export function TemaCatalogo({
  tema,
  modoInicial = MODO_CATALOGO_DEFAULT,
  slug,
  children,
}: {
  tema: string | null | undefined;
  modoInicial?: ModoCatalogo | null;
  slug: string;
  children: ReactNode;
}) {
  const [modo, setModo] = useState<ModoCatalogo>(
    normalizarModoCatalogo(modoInicial),
  );
  const temaNormalizado = normalizarTemaCatalogo(tema);

  useEffect(() => {
    setModo(resolverModoCatalogo(modoInicial, leerModoVisitante(slug)));
  }, [modoInicial, slug]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const html = document.documentElement;
    const teniaNoche = html.classList.contains("dark");
    html.classList.remove("dark");
    return () => {
      if (teniaNoche) html.classList.add("dark");
    };
  }, []);

  const alternar = useCallback(() => {
    setModo((actual) => {
      const siguiente: ModoCatalogo = actual === "noche" ? "dia" : "noche";
      guardarModoVisitante(slug, siguiente);
      return siguiente;
    });
  }, [slug]);

  const valor = useMemo(() => ({ modo, alternar }), [modo, alternar]);

  return (
    <ModoCatalogoContext.Provider value={valor}>
      <div
        data-catalogo-tema={temaNormalizado}
        data-catalogo-modo={modo}
        data-theme={temaNormalizado}
        className={cn(
          "catalogo-tema min-h-[calc(100dvh-4rem)] bg-paper text-ink",
          modo === "noche" ? "dark" : "",
        )}
      >
        {children}
      </div>
    </ModoCatalogoContext.Provider>
  );
}

export function useModoCatalogo(): ModoCatalogoContextValue {
  return (
    useContext(ModoCatalogoContext) ?? {
      modo: MODO_CATALOGO_DEFAULT,
      alternar: () => undefined,
    }
  );
}

/** Botón compacto Día/Noche para el encabezado del catálogo. */
export function BotonModoCatalogo() {
  const { modo, alternar } = useModoCatalogo();
  const oscuro = modo === "noche";

  return (
    <button
      type="button"
      onClick={alternar}
      aria-label={oscuro ? "Cambiar a modo día" : "Cambiar a modo noche"}
      title={oscuro ? "Modo día" : "Modo noche"}
      aria-pressed={oscuro}
      className="focus-ring inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-2 transition hover:border-line-strong hover:text-ink"
    >
      {oscuro ? (
        <Sun aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
      ) : (
        <Moon aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
      )}
    </button>
  );
}
