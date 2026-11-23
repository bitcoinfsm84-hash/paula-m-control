"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Indica si el bloque debe seguir animándose.
 *
 * Combina la visibilidad de la pestaña con el viewport del elemento. Si no se
 * recibe una referencia, sólo pausa cuando la pestaña está oculta.
 */
export function useVisible<T extends Element>(
  ref?: RefObject<T | null>,
): boolean {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let enPantalla = true;
    let observer: IntersectionObserver | null = null;

    const actualizar = () => {
      setVisible(
        typeof document === "undefined" ||
          (document.visibilityState === "visible" && enPantalla),
      );
    };

    actualizar();
    document.addEventListener("visibilitychange", actualizar);

    if (
      ref?.current &&
      typeof IntersectionObserver !== "undefined"
    ) {
      observer = new IntersectionObserver(
        ([entrada]) => {
          enPantalla = Boolean(entrada?.isIntersecting);
          actualizar();
        },
        { rootMargin: "160px" },
      );
      observer.observe(ref.current);
    }

    return () => {
      document.removeEventListener("visibilitychange", actualizar);
      observer?.disconnect();
    };
  }, [ref]);

  return visible;
}
