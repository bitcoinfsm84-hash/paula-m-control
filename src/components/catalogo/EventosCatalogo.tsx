"use client";

import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCatalogoPublico } from "@/hooks/useCatalogoPublico";
import type { EventoPromocional, EventoProducto, ProductoCatalogo } from "@/lib/eventosCatalogo";
import { precioCatalogo } from "@/lib/catalogo";

interface EventosCatalogoProps {
  negocioSlug?: string | null;
  maxItems?: number; // Máximo número de items a mostrar (default: 4)
  /** Lista de productos del catálogo para enriquecer los productos del evento */
  productosCatalogo?: ProductoCatalogo[];
  /**
   * Evento ya resuelto (demo). Si viene, no se consulta la API ni Supabase.
   * Con `null` explícito tampoco se consulta: el bloque simplemente no aparece.
   */
  evento?: EventoPromocional | null;
}

export function EventosCatalogo({
  negocioSlug,
  maxItems = 4,
  productosCatalogo = [],
  evento: eventoDado,
}: EventosCatalogoProps) {
  // Sin evento por prop se lee el catálogo real; con prop, no se toca la red.
  const delCatalogo = useCatalogoPublico(
    eventoDado !== undefined ? null : negocioSlug,
  );
  const evento = eventoDado !== undefined ? eventoDado : delCatalogo.evento;
  const cargando = eventoDado !== undefined ? false : delCatalogo.cargando;

  const productosMap = useMemo(
    () => new Map(productosCatalogo.map((p) => [p.id, p])),
    [productosCatalogo],
  );

  /**
   * Sólo los productos que existen en el catálogo. Antes, un id borrado (o
   * fuera del filtro vigente) generaba una tarjeta fantasma con el nombre
   * "Producto 11111111" y precio $0.
   */
  const productosEvento = useMemo(() => {
    if (!evento?.productos) return [];

    return evento.productos
      .map((pe) => ({ ...pe, producto: productosMap.get(pe.producto_id) }))
      .filter(
        (pe): pe is EventoProducto & { producto: ProductoCatalogo } =>
          Boolean(pe.producto),
      );
  }, [evento, productosMap]);

  if (cargando) return null;

  if (!evento) return null;

  // Sin productos válidos no se muestra un bloque vacío.
  if (productosEvento.length === 0) return null;

  const visibles = productosEvento.slice(0, maxItems);

  return (
    <section className="mb-6" aria-labelledby="evento-titulo">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 id="evento-titulo" className="font-display text-lg text-ink">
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
        {visibles.map((pe) => (
          <TarjetaEvento
            key={pe.producto_id}
            evento={evento}
            productoEvento={pe}
          />
        ))}
      </div>

      {productosEvento.length > maxItems && (
        <div className="mt-3 text-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              // Abrir modal/vista completa del evento
              window.dispatchEvent(
                new CustomEvent("evento:abrir-completo", {
                  detail: { evento, productosCatalogo },
                }),
              );
            }}
          >
            Ver todos los {productosEvento.length} productos de {evento.nombre}
          </Button>
        </div>
      )}
    </section>
  );
}

interface TarjetaEventoProps {
  evento: EventoPromocional;
  productoEvento: EventoProducto & { producto: ProductoCatalogo };
}

function TarjetaEvento({ evento, productoEvento }: TarjetaEventoProps) {
  const producto = productoEvento.producto;
  const precioBase = producto.precio_venta;
  const precioPromo =
    productoEvento.precio_promocional ??
    (evento.porcentaje_descuento
      ? Math.round(precioBase * (1 - evento.porcentaje_descuento / 100))
      : null);

  return (
    <article className="rounded-lg border border-line bg-surface p-3 flex flex-col">
      <div className="relative h-24 w-full rounded-md bg-surface-2 overflow-hidden">
        {producto.imagen_url ? (
          <img
            src={producto.imagen_url}
            alt={producto.nombre}
            className="h-full w-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-ink-3 text-lg">
            {producto.nombre.slice(0, 1).toUpperCase()}
          </div>
        )}
        {evento.porcentaje_descuento && (
          <span className="absolute left-2 top-2 z-10">
            <Badge tone="accent" className="text-xs">
              -{evento.porcentaje_descuento}%
            </Badge>
          </span>
        )}
      </div>
      <div className="mt-2 flex-1 min-w-0 flex flex-col">
        <h3 className="font-display text-sm text-ink line-clamp-1">
          {producto.nombre}
        </h3>
        <div className="mt-auto flex items-baseline gap-1.5">
          {precioPromo != null && precioPromo < precioBase && (
            <>
              <span className="text-xs text-ink-2 line-through">
                {precioCatalogo(precioBase)}
              </span>
              <span className="font-display text-sm text-ink">
                {precioCatalogo(precioPromo)}
              </span>
            </>
          )}
          {precioPromo == null && (
            <span className="font-display text-sm text-ink">
              {precioCatalogo(precioBase)}
            </span>
          )}
          {evento.porcentaje_descuento && (
            <Badge tone="accent" className="text-xs">
              -{evento.porcentaje_descuento}%
            </Badge>
          )}
        </div>
      </div>
    </article>
  );
}
