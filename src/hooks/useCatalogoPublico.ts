"use client";

import { useEffect, useState } from "react";
import type { EventoPromocional, EventoProducto, ProductoCatalogo } from "@/lib/eventosCatalogo";

interface UseCatalogoPublicoResult {
  evento: EventoPromocional | null;
  cargando: boolean;
  error: string | null;
}

// Key para cache en localStorage (solo cliente)
const CACHE_KEY = (slug: string | null) => `catalogo_evento_${slug ?? "default"}`;

/**
 * Hook para leer eventos promocionales del catálogo público.
 * Usa caché de 60 segundos para cuidar Egress/Disk IO.
 */
export function useCatalogoPublico(negocioSlug?: string | null): UseCatalogoPublicoResult {
  const [evento, setEvento] = useState<EventoPromocional | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const slug = negocioSlug ?? null;
    
    const fetchEvento = async () => {
      // Mock para demo: si el slug es "demo", devolvemos un evento mockeado
      // sin tocar Supabase (cero Egress/Disk IO).
      if (slug === "demo") {
        const hoy = new Date();
        const finDemo = new Date(hoy);
        finDemo.setDate(hoy.getDate() + 10); // 10 días de vigencia
        
        const mockEvento: EventoPromocional = {
          evento_id: "demo-evento-black-friday",
          nombre: "Black Friday Demo",
          tipo: "black-friday",
          fecha_inicio: hoy.toISOString().split("T")[0],
          fecha_fin: finDemo.toISOString().split("T")[0],
          porcentaje_descuento: 25,
          mensaje: "Solo por tiempo limitado en la demo",
          slug: "black-friday-demo",
          productos: [
            { producto_id: "11111111-1111-4111-8111-000000000001", precio_promocional: 21675 }, // Remera: 28900 * 0.75
            { producto_id: "11111111-1111-4111-8111-000000000002", precio_promocional: 48675 }, // Conjunto: 64900 * 0.75
            { producto_id: "11111111-1111-4111-8111-000000000003", precio_promocional: 88500 }, // Trench: 118000 * 0.75
            { producto_id: "11111111-1111-4111-8111-000000000004", precio_promocional: 99000 }, // Tapado: 132000 * 0.75
          ],
        };
        setEvento(mockEvento);
        setCargando(false);
        return;
      }
      
      try {
        setCargando(true);
        setError(null);

        const response = await fetch(`/api/catalogo/eventos/${slug ?? "default"}`, {
          cache: "force-cache", // Usa caché del navegador
          headers: {
            "Cache-Control": "public, max-age=60, s-maxage=60",
          },
        });

        if (!response.ok) {
          throw new Error("Error al cargar el evento");
        }

        const data = await response.json();
        
        if (data && data.length > 0) {
          setEvento(data as EventoPromocional);
        } else {
          setEvento(null);
        }
      } catch (e) {
        const mensaje = e instanceof Error ? e.message : "Error desconocido";
        setError(mensaje);
        setEvento(null);
      } finally {
        setCargando(false);
      }
    };

    fetchEvento();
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