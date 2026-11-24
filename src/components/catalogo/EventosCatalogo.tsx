"use client";

import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCatalogoPublico } from "@/hooks/useCatalogoPublico";
import type { EventoPromocional, EventoProducto, ProductoCatalogo } from "@/lib/eventosCatalogo";

interface EventosCatalogoProps {
  negocioSlug?: string | null;
  maxItems?: number; // Máximo número de items a mostrar (default: 4)
}

export function EventosCatalogo({ negocioSlug, maxItems = 4 }: EventosCatalogoProps) {
  const { evento, cargando } = useCatalogoPublico(negocioSlug);
  
  const productosEvento = useMemo(() => {
    if (!evento?.productos) return [];
    
    return evento.productos.slice(0, maxItems);
  }, [evento, maxItems]);

  if (cargando) return null;
  
  if (!evento) return null;

  return (
    <section className="mb-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-display text-lg text-ink">
          {evento.nombre}
          {evento.fecha_fin && (
            <span className="block text-sm font-normal text-ink-2">
              Vence el {evento.fecha_fin.split("-").reverse().join("/")}
            </span>
          )}
        </h2>
        <Badge tone="accent">{evento.tipo.replace("-", " ")}</Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {productosEvento.map((productoEvento) => (
          <TarjetaEvento
            key={productoEvento.producto_id}
            evento={evento}
            productoEvento={productoEvento}
          />
        ))}
      </div>

      {(evento.productos?.length ?? 0) > maxItems && (
        <div className="mt-3 text-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              // Abrir modal/vista completa del evento
            }}
          >
            Ver todos los {Math.max(0, evento.productos?.length ?? 0)} productos de {evento.nombre}
          </Button>
        </div>
      )}
    </section>
  );
}

interface TarjetaEventoProps {
  evento: EventoPromocional;
  productoEvento: EventoProducto;
}

function TarjetaEvento({ evento, productoEvento }: TarjetaEventoProps) {
  return (
    <div className="rounded-lg border border-line bg-surface p-3">
      <div className="flex items-start gap-3">
        <div className="relative h-20 w-20 rounded-md bg-surface-2 overflow-hidden">
          <div className="flex h-full w-full items-center justify-center text-ink-3 text-lg">
            {productoEvento.producto_id.slice(0, 8).toUpperCase()}
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-display text-sm text-ink">
            Producto {productoEvento.producto_id.slice(0, 8)}
          </h3>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            {productoEvento.precio_promocional && (
              <span className="font-display text-sm text-ink">
                ${productoEvento.precio_promocional.toLocaleString("es-AR")}
              </span>
            )}
            {evento.porcentaje_descuento && (
              <Badge tone="accent" className="text-xs">
                -{evento.porcentaje_descuento}%
              </Badge>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}