"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";

import { linkWhatsapp } from "@/lib/catalogo";

const SECCIONES = [
  { id: "inicio", etiqueta: "Inicio" },
  { id: "quienes-somos", etiqueta: "Quiénes somos" },
  { id: "servicios", etiqueta: "Servicios y catálogo" },
  { id: "contacto", etiqueta: "Contacto" },
] as const;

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
        className={claseBase}
      >
        <MessageCircle className="h-5 w-5 text-accent" aria-hidden="true" />
      </a>
    </div>
  );
}
