"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const INTRO_DURATION = 1500; // 1.5s
const FADE_DURATION = 400; // 400ms fade out
const SESSION_KEY = "pm.intro.visto";

/**
 * Intro breve centrada en la marca.
 * - Se muestra una sola vez por sesión (sessionStorage)
 * - Solo en rutas protegidas (después de login)
 * - Duración ~1.5s + 400ms fade out
 * - Omitible con click/tecla/touch
 * - Desacoplada de red: nunca bloquea ni muestra "cargando"
 */
export function IntroSplash() {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    // Solo en cliente
    if (typeof window === "undefined") return;

    // Verificar si ya se vio en esta sesión
    const yaVisto = sessionStorage.getItem(SESSION_KEY);
    if (yaVisto) return;

    // Mostrar intro
    requestAnimationFrame(() => {
      setVisible(true);
    });

    // Auto-ocultar después de la duración
    const timer = setTimeout(() => {
      setFading(true);
      setTimeout(() => {
        setVisible(false);
        sessionStorage.setItem(SESSION_KEY, "1");
      }, FADE_DURATION);
    }, INTRO_DURATION);

    // Permitir omitir con interacción del usuario
    const omitir = () => {
      if (!visible || fading) return;
      clearTimeout(timer);
      setFading(true);
      setTimeout(() => {
        setVisible(false);
        sessionStorage.setItem(SESSION_KEY, "1");
      }, FADE_DURATION);
    };

    // Click, tecla o touch en cualquier parte omite la intro
    document.addEventListener("click", omitir, { once: true, passive: true });
    document.addEventListener("keydown", omitir, { once: true, passive: true });
    document.addEventListener("touchstart", omitir, { once: true, passive: true });

    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", omitir);
      document.removeEventListener("keydown", omitir);
      document.removeEventListener("touchstart", omitir);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="presentation"
      aria-hidden="true"
      className={cn(
        "fixed inset-0 z-[100] grid place-items-center bg-paper transition-opacity duration-[400ms] ease-paper",
        fading && "opacity-0 pointer-events-none"
      )}
    >
      <div className="flex flex-col items-center gap-4 animate-rise">
        <img
          src="/icons/icon-512x512.png"
          alt=""
          aria-hidden="true"
          width={96}
          height={96}
          className="rounded-[20px] shadow-sheet"
          decoding="async"
          fetchPriority="high"
        />
        <p className="font-display text-lg text-ink-2 tracking-tight">
          Paula M control
        </p>
      </div>
    </div>
  );
}