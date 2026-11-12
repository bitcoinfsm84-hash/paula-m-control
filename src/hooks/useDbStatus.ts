"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  getDbStatus,
  openDatabase,
  subscribeDbStatus,
  type DbStatus,
} from "@/db/dexie";

/**
 * Hook de estado de IndexedDB.
 *
 * Sirve para que la UI no quede en un skeleton infinito cuando otra pestaña con
 * una versión anterior bloquea el upgrade de la base: expone `bloqueada`,
 * `error` (mensaje listo para mostrar) y `reintentar`.
 *
 * Se usa internamente en todos los hooks de datos y también puede consumirse
 * desde el layout para mostrar un banner.
 */
export interface DbStatusHook extends DbStatus {
  /** La base está abierta y consultable. */
  listo: boolean;
  /** Reintenta abrir la base (por ejemplo, después de cerrar la otra pestaña). */
  reintentar: () => void;
  /** Tiempo que lleva la base abriéndose (ms). Útil para timeouts de UI. */
  tiempoAbriendo: number;
}

const TIEMPO_MAXIMO_CARGA_MS = 15_000; // 15s: si la base no abre, mostramos error

export function useDbStatus(): DbStatusHook {
  const [estado, setEstado] = useState<DbStatus>(getDbStatus);
  const [tiempoAbriendo, setTiempoAbriendo] = useState(0);
  const inicioAbriendoRef = useRef<number | null>(null);

  useEffect(() => {
    const desuscribir = subscribeDbStatus(setEstado);
    setEstado(getDbStatus());

    const actual = getDbStatus();
    if (actual.estado === "inicial" || actual.estado === "abriendo") {
      inicioAbriendoRef.current = Date.now();
      void openDatabase().catch(() => undefined);
    } else {
      inicioAbriendoRef.current = null;
    }

    return desuscribir;
  }, []);

  // Timer para trackear cuánto lleva abriéndose la base
  useEffect(() => {
    if (estado.estado === "abriendo" && inicioAbriendoRef.current) {
      const id = setInterval(() => {
        setTiempoAbriendo(Date.now() - inicioAbriendoRef.current!);
      }, 200);
      return () => clearInterval(id);
    }
    if (estado.estado !== "abriendo") {
      setTiempoAbriendo(0);
      inicioAbriendoRef.current = null;
    }
  }, [estado.estado]);

  const reintentar = useCallback(() => {
    inicioAbriendoRef.current = Date.now();
    void openDatabase().catch(() => undefined);
  }, []);

  return {
    ...estado,
    listo: estado.estado === "lista",
    reintentar,
    tiempoAbriendo,
  };
}
