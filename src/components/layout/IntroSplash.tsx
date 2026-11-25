"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const INTRO_DURATION = 1200; // 1.2s
const FADE_DURATION = 300; // 300ms fade out
const SESSION_KEY = "pm.intro.visto";

/**
 * Intro de marca breve: solo el logo, sin texto.
 * - Se muestra una sola vez por sesión (sessionStorage)
 * - Solo en rutas protegidas (después de login)
 * - Duración ~1.2s + 300ms fade out
 * - Omitible con click/tecla/touch
 * - Desacoplada de red: nunca bloquea ni muestra "cargando"
 */
export function IntroSplash() {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const yaVisto = sessionStorage.getItem(SESSION_KEY);
    if (yaVisto) return;

    requestAnimationFrame(() => {
      setVisible(true);
    });

    const timer = setTimeout(() => {
      setFading(true);
      setTimeout(() => {
        setVisible(false);
        sessionStorage.setItem(SESSION_KEY, "1");
      }, FADE_DURATION);
    }, INTRO_DURATION);

    const omitir = () => {
      if (!visible || fading) return;
      clearTimeout(timer);
      setFading(true);
      setTimeout(() => {
        setVisible(false);
        sessionStorage.setItem(SESSION_KEY, "1");
      }, FADE_DURATION);
    };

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
        "fixed inset-0 z-[100] grid place-items-center bg-paper transition-opacity ease-paper",
        fading && "opacity-0 pointer-events-none",
        !fading && "opacity-100"
      )}
      style={{ transitionDuration: `${FADE_DURATION}ms` }}
    >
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
    </div>
  );
}