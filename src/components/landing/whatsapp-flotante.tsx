"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";

import { linkWhatsapp } from "@/lib/catalogo";

const SECCIONES = [
  { id: "inicio", etiqueta: "Inicio" },
  { id: "quienes-somos", etiqueta: "Quiénes somos" },
  { id: "servicios", etiqueta: "Servicios y catálogo" },
  { id: "contacto", etiqueta: "Contacto" },
] as const;

/** Glifo oficial de WhatsApp, inline para no sumar requests ni dependencias. */
function IconoWhatsApp({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

interface WhatsappFlotanteProps {
  telefono: string | null;
  nombreNegocio: string;
}

/**
 * Acceso fijo a WhatsApp para reemplazar el formulario inferior.
 * No guarda datos ni hace consultas: arma el saludo en memoria.
 */
export function WhatsappFlotante({
  telefono,
  nombreNegocio,
}: WhatsappFlotanteProps) {
  const [seccion, setSeccion] = useState("Inicio");
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      return;
    }

    const nodos = SECCIONES.map((item) => document.getElementById(item.id)).filter(
      (nodo): nodo is HTMLElement => nodo !== null,
    );
    if (nodos.length === 0) return;

    const observador = new IntersectionObserver(
      (entradas) => {
        const visible = entradas
          .filter((entrada) => entrada.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const encontrada = SECCIONES.find(
          (item) => item.id === visible.target.id,
        );
        if (encontrada) setSeccion(encontrada.etiqueta);
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0, 0.25, 0.5] },
    );

    nodos.forEach((nodo) => observador.observe(nodo));
    return () => observador.disconnect();
  }, []);

  const mensaje = useMemo(() => {
    const comercio = nombreNegocio.trim() || "tu comercio";
    const contexto =
      seccion === "Inicio"
        ? "Estoy recorriendo tu página"
        : `Estoy viendo la sección "${seccion}" de tu página`;
    return `¡Hola, ${comercio}! ${contexto} y quería hacerte una consulta.`;
  }, [nombreNegocio, seccion]);

  const href = linkWhatsapp(telefono, mensaje);

  const copiar = async () => {
    setError("");
    setCopiado(false);
    try {
      await navigator.clipboard.writeText(mensaje);
      setCopiado(true);
    } catch {
      setError("No pudimos copiar la consulta. Escribinos cuando tengas el número.");
    }
  };

  const claseBase =
    "focus-ring grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-ink shadow-paper transition-transform hover:-translate-y-0.5 sm:h-12 sm:w-12";

  const claseWhatsApp =
    "focus-ring grid h-14 w-14 place-items-center rounded-full bg-[#25D366] text-white shadow-[0_14px_30px_-10px_rgba(37,211,102,0.85)] ring-1 ring-black/10 transition-transform hover:-translate-y-0.5 hover:bg-[#1FBE5A] active:translate-y-0 sm:h-16 sm:w-16";

  if (!href) {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2">
        {error ? (
          <p
            role="alert"
            className="max-w-56 rounded-md border border-line bg-surface px-2 py-1 text-[11px] text-ink-2 shadow-paper"
          >
            {error}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void copiar()}
          className={claseBase}
          title="El comercio todavía no configuró un número de WhatsApp"
          aria-label={
            copiado ? "Consulta copiada" : "Copiar consulta para WhatsApp"
          }
        >
          {copiado ? (
            <Check className="h-5 w-5 text-success" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4 text-accent" aria-hidden="true" />
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Escribir por WhatsApp a ${nombreNegocio}`}
        title={`Escribir por WhatsApp a ${nombreNegocio}`}
        className={claseWhatsApp}
      >
        <IconoWhatsApp className="h-7 w-7 drop-shadow-[0_1px_1px_rgba(0,0,0,0.18)] sm:h-8 sm:w-8" />
      </a>
    </div>
  );
}
