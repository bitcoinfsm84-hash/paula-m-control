"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { MarcaApertura } from "./marca-apertura";

const INTRO_DURATION = 1200; // 1.2s
const FADE_DURATION = 300; // 300ms fade out
const SESSION_KEY = "pm.intro.visto";

/**
 * Intro de marca breve: logo + nombre de la app, centrados.
 * - Se muestra una sola vez por sesión (sessionStorage)
 * - Solo en rutas protegidas (después de login)
 * - Duración ~1.2s + 300ms fade out
 * - Omitible con click/tecla/touch
 * - Desacoplada de red: nunca bloquea ni muestra "cargando"
 * - pointer-events-none: el clic que la omite también llega al destino
 */
export function IntroSplash() {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);
  const visibleRef = useRef(false);
  const fadingRef = useRef(false);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let yaVisto: string | null = null;
    try {
      yaVisto = sessionStorage.getItem(SESSION_KEY);
    } catch {
      /* sessionStorage bloqueado: mostramos la intro igual */
    }
    if (yaVisto) return;

    visibleRef.current = true;
    const raf = requestAnimationFrame(() => {
      setVisible(true);
    });

    const cerrar = () => {
      if (!visibleRef.current || fadingRef.current) return;
      fadingRef.current = true;
      setFading(true);
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        /* almacenamiento bloqueado */
      }
      fadeTimerRef.current = setTimeout(() => {
        visibleRef.current = false;
        fadingRef.current = false;
        setVisible(false);
        fadeTimerRef.current = null;
      }, FADE_DURATION);
    };

    const timer = setTimeout(cerrar, INTRO_DURATION);

    document.addEventListener("click", cerrar, { once: true, passive: true });
    document.addEventListener("keydown", cerrar, { once: true, passive: true });
    document.addEventListener("touchstart", cerrar, { once: true, passive: true });

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      if (fadeTimerRef.current) {
        clearTimeout(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
      visibleRef.current = false;
      fadingRef.current = false;
      document.removeEventListener("click", cerrar);
      document.removeEventListener("keydown", cerrar);
      document.removeEventListener("touchstart", cerrar);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="presentation"
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-0 z-[100] grid place-items-center bg-paper transition-opacity ease-paper",
        fading && "opacity-0",
        !fading && "opacity-100"
      )}
      style={{ transitionDuration: `${FADE_DURATION}ms` }}
    >
      <MarcaApertura />
    </div>
  );
}
