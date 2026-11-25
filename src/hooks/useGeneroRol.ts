"use client";

import { useCallback, useEffect, useState } from "react";

import {
  GENERO_ROL_EVENT,
  GENERO_ROL_KEY,
  normalizarGeneroRol,
  type GeneroRol,
} from "@/lib/rolGenero";

function leer(): GeneroRol {
  if (typeof window === "undefined") return "auto";
  try {
    return normalizarGeneroRol(window.localStorage.getItem(GENERO_ROL_KEY));
  } catch {
    return "auto";
  }
}

/**
 * Preferencia de género para los rótulos de rol.
 *
 * Vive solo en `localStorage`: no viaja a Supabase ni dispara lecturas. Se
 * sincroniza entre pestañas con el evento `storage` y con un evento propio.
 */
export function useGeneroRol(): {
  genero: GeneroRol;
  setGenero: (valor: GeneroRol) => void;
} {
  const [genero, setGeneroEstado] = useState<GeneroRol>("auto");

  useEffect(() => {
    setGeneroEstado(leer());

    const alCambiar = () => setGeneroEstado(leer());
    const alStorage = (evento: StorageEvent) => {
      if (evento.key === GENERO_ROL_KEY) alCambiar();
    };

    window.addEventListener(GENERO_ROL_EVENT, alCambiar);
    window.addEventListener("storage", alStorage);
    return () => {
      window.removeEventListener(GENERO_ROL_EVENT, alCambiar);
      window.removeEventListener("storage", alStorage);
    };
  }, []);

  const setGenero = useCallback((valor: GeneroRol) => {
    const normalizado = normalizarGeneroRol(valor);
    setGeneroEstado(normalizado);
    try {
      window.localStorage.setItem(GENERO_ROL_KEY, normalizado);
      window.dispatchEvent(new Event(GENERO_ROL_EVENT));
    } catch {
      /* almacenamiento bloqueado: queda solo en memoria */
    }
  }, []);

  return { genero, setGenero };
}
