"use client";

import { useEffect, useState } from "react";
import type { EventoPromocional, ProductoCatalogo } from "@/lib/eventosCatalogo";

interface UseCatalogoPublicoResult {
  evento: EventoPromocional | null;
  cargando: boolean;
  error: string | null;
}

/**
 * Hook para leer eventos promocionales del catálogo público.
 *
 * - **Sin slug no consulta nada** (la demo recibe su evento por prop): cero
 *   requests y cero Egress.
 * - `/demo` nunca pasa por acá: su evento se arma con `demoEvento.ts`.
 * - Usa caché de 60 segundos para cuidar Egress/Disk IO.
 * - La API devuelve un **array** de eventos; se toma el primero.
 */
export function useCatalogoPublico(negocioSlug?: string | null): UseCatalogoPublicoResult {
  const [evento, setEvento] = useState<EventoPromocional | null>(null);
  const [cargando, setCargando] = useState(Boolean(negocioSlug));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const slug = (negocioSlug ?? "").trim() || null;

    // Sin slug (o demo, que trae el evento por prop) no se consulta la API.
    if (!slug) {
      setEvento(null);
      setError(null);
      setCargando(false);
      return;
    }

    let activo = true;
    setCargando(true);
    setError(null);

    const fetchEvento = async () => {
      try {
        const response = await fetch(`/api/catalogo/eventos/${encodeURIComponent(slug)}`, {
          cache: "force-cache", // Usa caché del navegador
          headers: {
            "Cache-Control": "public, max-age=60, s-maxage=60",
          },
        });

        if (!response.ok) {
          throw new Error("Error al cargar el evento");
        }

        const data = (await response.json()) as unknown;
        // La RPC devuelve un set (array): el primer elemento es el evento vigente.
        const fila = Array.isArray(data) ? data[0] : data;
        if (!activo) return;
        setEvento(fila ? (fila as EventoPromocional) : null);
      } catch (e) {
        if (!activo) return;
        setError(e instanceof Error ? e.message : "Error desconocido");
        setEvento(null);
      } finally {
        if (activo) setCargando(false);
      }
    };

    void fetchEvento();

    return () => {
      activo = false;
    };
  }, [negocioSlug]);

  return { evento, cargando, error };
}

/**
 * Obtiene productos del evento con datos completos
 */
export async function obtenerProductosEvento(
  evento: EventoPromocional,
  productosCatalogo: ProductoCatalogo[]
): Promise<Array<ProductoCatalogo & { evento_id: string; precio_promocional: number | null }>> {
  if (!evento.productos) return [];

  const productosMap = new Map(
    productosCatalogo.map((p) => [p.id, p])
  );

  return evento.productos
    .map((ep) => {
      const producto = productosMap.get(ep.producto_id);
      if (!producto) return null;

      return {
        ...producto,
        evento_id: evento.evento_id,
        precio_promocional: ep.precio_promocional,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);
}
