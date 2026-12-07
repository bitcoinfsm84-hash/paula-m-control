"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock3, Copy, ExternalLink, MessageCircle, ShoppingBag } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { formatDateShort, formatMoney } from "@/lib/format";
import { precioCatalogo } from "@/lib/catalogo";
import { linkWhatsapp, destinoWhatsapp, type NegocioCatalogo } from "@/lib/catalogo";
import type { EventoPromocional, EventoProducto, ProductoCatalogo } from "@/lib/eventosCatalogo";
import { formatearContadorCompleto } from "@/lib/eventosAdmin";

interface EventoCompletoModalProps {
  open: boolean;
  onClose: () => void;
  evento: EventoPromocional | null;
  negocio: NegocioCatalogo;
  productosCatalogo: ProductoCatalogo[];
  referido?: string | null;
  vendedorTelefono?: string | null;
  vendedorNombre?: string | null;
}

export function EventoCompletoModal({
  open,
  onClose,
  evento,
  negocio,
  productosCatalogo,
  referido,
  vendedorTelefono,
  vendedorNombre,
}: EventoCompletoModalProps) {
  const { toast } = useToast();
  const [copiado, setCopiado] = useState<string | null>(null);

  const productosMap = useMemo(
    () => new Map(productosCatalogo.map((p) => [p.id, p])),
    [productosCatalogo],
  );

  const productosEvento = useMemo(() => {
    if (!evento?.productos) return [];
    
    return evento.productos.map((pe) => ({
      ...pe,
      producto: productosMap.get(pe.producto_id),
    })).filter((pe): pe is EventoProducto & { producto: ProductoCatalogo } => 
      pe.producto !== undefined
    );
  }, [evento, productosMap]);

  const contador = evento?.fecha_fin 
    ? formatearContadorCompleto(evento.fecha_fin)
    : { dias: 0, horas: 0, minutos: 0, segundos: 0, texto: "", vencido: false };

  // El aviso de "copiado" se oculta solo. Antes había un intervalo de 1 s que
  // re-renderizaba el modal permanentemente sin necesidad.
  useEffect(() => {
    if (!copiado) return;
    const timer = window.setTimeout(() => setCopiado(null), 2200);
    return () => window.clearTimeout(timer);
  }, [copiado]);

  const [, setTick] = useState(0);
  useEffect(() => {
    if (!open || !evento?.fecha_fin || contador.vencido) return;
    const timer = window.setInterval(() => setTick(t => t + 1), 1000);
    return () => window.clearInterval(timer);
  }, [open, evento?.fecha_fin, contador.vencido]);

  const contadorActual = evento?.fecha_fin 
    ? formatearContadorCompleto(evento.fecha_fin)
    : { dias: 0, horas: 0, minutos: 0, segundos: 0, texto: "", vencido: true };

  const copiarLinkProducto = async (producto: ProductoCatalogo, nombre: string) => {
    // Usar slug del producto si existe, sino ID (igual que la ficha pública)
    const productoPath = producto.slug ? encodeURIComponent(producto.slug) : encodeURIComponent(producto.id);
    const url = typeof window !== "undefined" 
      ? window.location.origin + "/catalogo/" + encodeURIComponent(negocio.slug) + "/" + productoPath + (referido ? "?ref=" + encodeURIComponent(referido) : "")
      : "";
    
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(producto.id);
      toast({ title: "Link copiado", description: nombre + " listo para compartir", tone: "success" });
      // El useEffect de `copiado` se encarga de limpiar el aviso y su timer.
    } catch {
      toast({ title: "No pudimos copiar", description: "Seleccioná el link manualmente", tone: "error" });
    }
  };

  const abrirWhatsApp = (producto: ProductoCatalogo, precioPromo?: number | null) => {
    const destino = destinoWhatsapp(
      { telefono: negocio.telefono, nombre_negocio: negocio.nombre_negocio },
      { telefono: vendedorTelefono, nombre: vendedorNombre }
    );
    
    if (!destino) return;

    const precioBase = producto.precio_venta;
    const precioFinal = precioPromo ?? precioBase;
    // Usar slug del producto si existe, sino ID (igual que la ficha pública)
    const productoPath = producto.slug ? encodeURIComponent(producto.slug) : encodeURIComponent(producto.id);
    const urlProducto = typeof window !== "undefined" 
      ? window.location.origin + "/catalogo/" + encodeURIComponent(negocio.slug) + "/" + productoPath + (referido ? "?ref=" + encodeURIComponent(referido) : "")
      : "";
    
    const mensaje = "¡Hola! Me interesa *" + producto.nombre + "*" + (
      precioPromo ? " (en promo: " + formatMoney(precioFinal) + " vs " + formatMoney(precioBase) + ")" : " (" + formatMoney(precioFinal) + ")"
    ) + " — " + (evento?.nombre ?? "") + (contadorActual.vencido ? " (finalizado)" : " (" + contadorActual.texto + ")") + "\nLink: " + urlProducto;
    
    const link = linkWhatsapp(destino.telefono, mensaje);
    if (link) window.open(link, "_blank", "noopener,noreferrer");
  };

  if (!open || !evento) return null;

  // Helper to render a product card
  const renderProductCard = (pe: EventoProducto & { producto: ProductoCatalogo }) => {
    const producto = pe.producto;
    const precioBase = producto.precio_venta;
    const precioPromo = pe.precio_promocional ?? 
      (evento.porcentaje_descuento ? Math.round(precioBase * (1 - evento.porcentaje_descuento / 100)) : null);
    const hayPromo = precioPromo !== null && precioPromo < precioBase;
    const sinStock = (producto.stock_actual ?? 0) <= 0;

    return (
      <article 
        key={producto.id} 
        className={cn(
          "rounded-lg border border-line bg-surface p-3 flex flex-col",
          sinStock && "opacity-50"
        )}
      >
        <div className="relative h-28 w-full rounded-md bg-surface-2 overflow-hidden">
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
          {evento.porcentaje_descuento && hayPromo && (
            <span className="absolute left-2 top-2 z-10">
              <Badge tone="accent" className="text-xs">
                -{evento.porcentaje_descuento}%
              </Badge>
            </span>
          )}
          {sinStock && (
            <span className="absolute right-2 top-2 z-10">
              <Badge tone="neutral">Sin stock</Badge>
            </span>
          )}
        </div>
        <div className="mt-2 flex-1 min-w-0 flex flex-col">
          <h3 className="font-display text-sm text-ink line-clamp-1">
            {producto.nombre}
          </h3>
          <div className="mt-auto flex flex-col gap-1.5">
            <div className="flex items-baseline gap-1.5">
              {hayPromo ? (
                <>
                  <span className="text-xs text-ink-2 line-through">
                    {precioCatalogo(precioBase)}
                  </span>
                  <span className="font-display text-sm text-ink">
                    {precioCatalogo(precioPromo)}
                  </span>
                </>
              ) : (
                <span className="font-display text-sm text-ink">
                  {precioCatalogo(precioBase)}
                </span>
              )}
              {evento.porcentaje_descuento && hayPromo && (
                <Badge tone="accent" className="text-xs">
                  -{evento.porcentaje_descuento}%
                </Badge>
              )}
            </div>
            
            <div className="flex flex-wrap gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 gap-1.5"
                onClick={() => abrirWhatsApp(producto, precioPromo)}
                disabled={sinStock || contadorActual.vencido}
                title={sinStock ? "Sin stock" : contadorActual.vencido ? "Evento finalizado" : "Consultar por WhatsApp"}
                iconLeft={<MessageCircle className="h-3.5 w-3.5" />}
              >
                WhatsApp
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="flex-1 gap-1.5"
                onClick={() => copiarLinkProducto(producto, producto.nombre)}
                disabled={contadorActual.vencido}
                title={contadorActual.vencido ? "Evento finalizado" : "Copiar link del producto"}
                iconLeft={copiado === producto.id ? (
                  <Copy className="h-3.5 w-3.5 fill-current text-accent" />
                ) : (
                  <ExternalLink className="h-3.5 w-3.5" />
                )}
              >
                {copiado === producto.id ? "¡Copiado!" : "Link"}
              </Button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  if (!open || !evento) return null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={evento.nombre}
      description={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-ink">
              {evento.tipo.replace("-", " ")}
            </span>
            <Badge tone={contadorActual.vencido ? "neutral" : "accent"} className="shrink-0">
              {contadorActual.vencido ? "Finalizado" : contadorActual.texto}
            </Badge>
            {evento.porcentaje_descuento && (
              <Badge tone="accent">-{evento.porcentaje_descuento}%</Badge>
            )}
          </div>
        </>
      }
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs text-ink-3">Válido del {formatDateShort(evento.fecha_inicio)} al {formatDateShort(evento.fecha_fin)}</p>
            {evento.mensaje && (
              <p className="mt-1 text-sm text-ink-2">{evento.mensaje}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {contadorActual.vencido ? (
              <Badge tone="neutral">Finalizado</Badge>
            ) : (
              <div className="flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent">
                <Clock3 className="h-3 w-3" aria-hidden="true" />
                <span className="tabular">{contadorActual.dias}d {contadorActual.horas}h {contadorActual.minutos}m {contadorActual.segundos}s</span>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[60vh] overflow-y-auto">
          {productosEvento.length === 0 ? (
            <div className="col-span-full flex flex-col items-center justify-center py-12 text-center">
              <ShoppingBag className="h-10 w-10 text-ink-3" aria-hidden="true" />
              <p className="mt-2 text-sm text-ink-2">Este evento no tiene productos configurados.</p>
            </div>
          ) : (
            productosEvento.map((pe) => renderProductCard(pe))
          )}
        </div>

        <div className="rounded-md border border-line bg-surface-2/40 p-3 text-center text-sm text-ink-2">
          <p className="font-medium text-ink">Compartí este evento</p>
          <p className="mt-1 font-mono text-xs text-ink-3 truncate">
            {"/catalogo/" + negocio.slug + "?evento=" + (evento.slug ?? evento.evento_id)}
          </p>
        </div>
      </div>
    </Sheet>
  );
}

function cn(...clases: (string | boolean | undefined | null)[]): string {
  return clases.filter(Boolean).join(" ");
}