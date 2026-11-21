"use client";

import { useEffect, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  destinoWhatsapp,
  esVendedorPublico,
  limpiarNombreVendedor,
  linkWhatsapp,
  mensajeCompraProducto,
  preciosProducto,
  referenciaInternaDe,
  urlAbsoluta,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { cn } from "@/lib/utils";
import {
  esRefVendedor,
  obtenerDatosVendedor,
  type DatosVendedor,
} from "@/lib/vendedoresNube";

function copiarConSeleccion(texto: string): boolean {
  if (typeof document === "undefined") return false;

  try {
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const copiado = document.execCommand("copy");
    document.body.removeChild(area);
    return copiado;
  } catch {
    return false;
  }
}

async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* permiso denegado: probamos el fallback */
  }
  return copiarConSeleccion(texto);
}

export interface AccionesProductoProps {
  negocio: NegocioCatalogo;
  producto: ProductoCatalogo;
  /** Nombre de quien recomendó (se usa solo en el mensaje, no en la URL). */
  referido?: string | null;
  /** Color elegido en la ficha (Fase 17); viaja en el mensaje de WhatsApp. */
  colorSeleccionado?: string | null;
}

/**
 * Cierre de compra de la ficha pública (Fase 10).
 *
 * Es cliente porque necesita `window.location.origin` para armar el link
 * absoluto que viaja por WhatsApp. El mensaje lleva nombre, SKU, precio, link y
 * la atribución si la clienta llegó por `?ref=`. La URL canónica de la ficha
 * (sin `ref`) se usa tanto acá como en `generateMetadata`.
 *
 * "Copiar Link" usa `navigator.clipboard` y, si el navegador lo bloquea, cae al
 * `execCommand` clásico; si tampoco se puede, deja la URL visible para copiarla
 * a mano. Si el negocio no cargó teléfono, se oculta el CTA de WhatsApp pero el
 * link igual se puede copiar.
 */
export function AccionesProducto({
  negocio,
  producto,
  referido,
  colorSeleccionado,
}: AccionesProductoProps) {
  const [origen, setOrigen] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [mensajeCopiado, setMensajeCopiado] = useState(false);
  const [errorCopia, setErrorCopia] = useState(false);
  const [vendedor, setVendedor] = useState<DatosVendedor | null>(null);

  useEffect(() => {
    setOrigen(window.location.origin);
  }, []);

  useEffect(() => {
    let activo = true;
    if (!esRefVendedor(referido)) {
      setVendedor(null);
      return;
    }
    void obtenerDatosVendedor(negocio.slug, referido).then((datos) => {
      if (activo) setVendedor(datos);
    });
    return () => {
      activo = false;
    };
  }, [negocio.slug, referido]);

  useEffect(() => {
    if (!copiado) return;
    const timer = window.setTimeout(() => setCopiado(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copiado]);

  useEffect(() => {
    if (!mensajeCopiado) return;
    const timer = window.setTimeout(() => setMensajeCopiado(false), 2200);
    return () => window.clearTimeout(timer);
  }, [mensajeCopiado]);

  const rutaCanonica = urlProducto(
    negocio.slug,
    producto.slug ?? producto.id,
    referido,
  );
  const referidoVisible = esRefVendedor(referido)
    ? esVendedorPublico(vendedor?.rol)
      ? limpiarNombreVendedor(vendedor?.nombre)
      : null
    : referido;
  const rutaVenta = `${rutaCanonica}${rutaCanonica.includes("?") ? "&" : "?"}vender=1`;
  const url = origen ? urlAbsoluta(rutaVenta, origen) : rutaVenta;
  // El mensaje usa el precio que ve la clienta: la oferta si está vigente.
  const { contadoVigente, resumenCuotas } = preciosProducto(producto);
  // Fase 54: sólo la revendedora se muestra como vendedora pública; una
  // empleada dirige el WhatsApp al negocio y deja la referencia interna.
  const publico = esVendedorPublico(vendedor?.rol);
  const destino = destinoWhatsapp(negocio, publico ? vendedor : null);
  const nombreVendedor = publico ? limpiarNombreVendedor(vendedor?.nombre) : null;
  const referenciaInterna = referenciaInternaDe(vendedor?.rol, vendedor?.nombre);
  const mensaje = mensajeCompraProducto(
    producto.nombre,
    producto.codigo,
    contadoVigente,
    url,
    referidoVisible,
    colorSeleccionado,
    nombreVendedor,
    resumenCuotas,
    referenciaInterna,
  );
  const whatsapp = destino ? linkWhatsapp(destino.telefono, mensaje) : null;

  async function copiarMensaje() {
    const ok = await copiarTexto(mensaje);
    setMensajeCopiado(ok);
  }

  async function copiarLink() {
    const absoluta =
      typeof window !== "undefined"
        ? urlAbsoluta(
            rutaVenta,
            window.location.origin,
          )
        : url;

    const ok = await copiarTexto(absoluta);

    if (ok) {
      setErrorCopia(false);
      setCopiado(true);
    } else {
      setCopiado(false);
      setErrorCopia(true);
    }
  }

  return (
    <div className="space-y-3">
      {whatsapp ? (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            buttonVariants({ variant: "primary", size: "lg" }),
            "w-full min-h-[56px] gap-2 text-[1.0625rem]",
          )}
        >
          <MessageCircle
            aria-hidden="true"
            className="h-5 w-5"
            strokeWidth={1.9}
          />
          Comprar por WhatsApp
        </a>
      ) : (
        <div className="space-y-2">
          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => void copiarMensaje()}
            className="min-h-[56px] gap-2 text-[1.0625rem]"
            iconLeft={
              mensajeCopiado ? (
                <Check aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
              ) : (
                <MessageCircle
                  aria-hidden="true"
                  className="h-5 w-5"
                  strokeWidth={1.9}
                />
              )
            }
          >
            {mensajeCopiado ? "¡Mensaje copiado!" : "Copiar mensaje para WhatsApp"}
          </Button>
          <p className="text-center text-xs text-ink-3">
            {destino
              ? "Copiá el mensaje y envialo por WhatsApp."
              : "El negocio no tiene un teléfono cargado: copiá el mensaje y envialo a mano."}
          </p>
        </div>
      )}

      <Button
        type="button"
        variant="outline"
        size="md"
        fullWidth
        onClick={() => void copiarLink()}
        iconLeft={
          copiado ? (
            <Check aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          ) : (
            <Copy aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
          )
        }
        className={cn("gap-2", copiado && "text-accent")}
      >
        {copiado ? "¡Copiado!" : "Copiar Link"}
      </Button>

      {copiado ? (
        <p role="status" className="text-center text-sm font-medium text-accent">
          ¡Copiado! Ya podés pegarlo en WhatsApp.
        </p>
      ) : null}

      {errorCopia ? (
        <div
          role="alert"
          className="space-y-1.5 rounded-md border border-amber/40 bg-amber-soft/60 px-3 py-2 text-sm text-ink-2"
        >
          <p>No pudimos copiarlo. Copiá el link a mano:</p>
          <code className="block select-all break-all rounded-sm bg-surface px-2 py-1 font-mono text-xs text-ink">
            {url}
          </code>
        </div>
      ) : null}
    </div>
  );
}
