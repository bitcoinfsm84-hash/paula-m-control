"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";

export interface UseLiveQueryWithTimeoutOptions {
  /** Tiempo máximo en ms antes de reintentar / mostrar error. */
  timeoutMs?: number;
  /** Reintentos automáticos antes de mostrar el error. */
  maxRetries?: number;
  /** Espera base entre reintentos (se multiplica por intento). */
  retryDelayMs?: number;
  onTimeout?: () => void;
  onError?: (error: Error) => void;
}

export interface UseLiveQueryWithTimeoutResult<T> {
  data: T | undefined;
  isLoading: boolean;
  error: Error | null;
  retry: () => void;
  retryCount: number;
}

/**
 * Envuelve `useLiveQuery` de Dexie con:
 * - timeout para no dejar la UI en skeleton eterno;
 * - reintentos automáticos re-suscribiendo la query;
 * - `retry()` manual;
 * - error explícito al agotar los intentos.
 *
 * Conserva la reactividad de `useLiveQuery`: cuando cambia IndexedDB, el
 * resultado se vuelve a emitir sin recargar la página.
 */
export function useDexieLiveQueryWithTimeout<T>(
  query: () => Promise<T>,
  deps: React.DependencyList = [],
  options: UseLiveQueryWithTimeoutOptions = {},
): UseLiveQueryWithTimeoutResult<T> {
  const {
    timeoutMs = 10_000,
    maxRetries = 2,
    retryDelayMs = 1_000,
    onTimeout,
    onError,
  } = options;

  const [retryToken, setRetryToken] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [directData, setDirectData] = useState<T | undefined>(undefined);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  // La clave incluye el token de reintento para forzar una nueva suscripción.
  const liveData = useLiveQuery(query, [...deps, retryToken]);

  // Respaldo directo: si la suscripción reactiva tarda en emitir (primer
  // arranque, apertura de IndexedDB o migración), una lectura directa de Dexie
  // pinta los datos sin esperar. Se reintenta durante los primeros segundos
  // para capturar también la siembra inicial de la demo.
  useEffect(() => {
    let activo = true;
    setDirectData(undefined);

    const ejecutar = () => {
      query()
        .then((resultado) => {
          if (activo) setDirectData(resultado);
        })
        .catch(() => {
          // El timeout y el error se manejan arriba.
        });
    };

    ejecutar();
    const timers = [setTimeout(ejecutar, 600), setTimeout(ejecutar, 1_800)];

    return () => {
      activo = false;
      for (const timer of timers) clearTimeout(timer);
    };
  }, [...deps, retryToken]);

  const data = liveData ?? directData;

  const clearTimers = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (retryRef.current) clearTimeout(retryRef.current);
    timeoutRef.current = null;
    retryRef.current = null;
  }, []);

  const retry = useCallback(() => {
    clearTimers();
    setError(null);
    setTimedOut(false);
    setRetryCount(0);
    setRetryToken((token) => token + 1);
  }, [clearTimers]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  useEffect(() => {
    // Si ya hay datos, no hay nada que esperar.
    if (data !== undefined) {
      clearTimers();
      if (error) setError(null);
      if (timedOut) setTimedOut(false);
      return;
    }

    // Si ya agotamos los reintentos, no programamos otro.
    if (timedOut) return;

    timeoutRef.current = setTimeout(() => {
      if (!mountedRef.current) return;

      if (retryCount < maxRetries) {
        onTimeout?.();
        retryRef.current = setTimeout(() => {
          if (!mountedRef.current) return;
          setRetryCount((count) => count + 1);
          setRetryToken((token) => token + 1);
        }, retryDelayMs * (retryCount + 1));
      } else {
        const timeoutError = new Error(
          "La libreta tardó demasiado en cargar. Probá de nuevo.",
        );
        setError(timeoutError);
        setTimedOut(true);
        onError?.(timeoutError);
      }
    }, timeoutMs);

    return clearTimers;
  }, [
    data,
    error,
    timedOut,
    retryCount,
    maxRetries,
    timeoutMs,
    retryDelayMs,
    onTimeout,
    onError,
    clearTimers,
  ]);

  return {
    data,
    isLoading: data === undefined && !error,
    error,
    retry,
    retryCount,
  };
}

/**
 * Alias para consultas que no vienen de Dexie. Mantiene la misma API para no
 * cambiar los imports existentes.
 */
export function useLiveQueryWithTimeout<T>(
  query: () => Promise<T>,
  deps: React.DependencyList = [],
  options: UseLiveQueryWithTimeoutOptions = {},
): UseLiveQueryWithTimeoutResult<T> {
  return useDexieLiveQueryWithTimeout(query, deps, options);
}
