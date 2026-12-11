"use client";

import { useEffect, useState } from "react";

import { leerContadorProCliente } from "@/lib/contadorProCliente";
import type { ContadorPro } from "@/lib/contadorPro";

/**
 * Contador público para la pantalla de contratación.
 *
 * Una sola lectura al montar (la caché del módulo evita repetir la RPC). Si no
 * hay contador, `contador` queda `null` y el precio cae al de lista.
 */
export function useContadorPro(enabled = true): {
  contador: ContadorPro | null;
  cargando: boolean;
} {
  const [contador, setContador] = useState<ContadorPro | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setCargando(false);
      return;
    }

    let activo = true;
    void leerContadorProCliente().then((valor) => {
      if (!activo) return;
      setContador(valor);
      setCargando(false);
    });
    return () => {
      activo = false;
    };
  }, [enabled]);

  return { contador, cargando };
}
