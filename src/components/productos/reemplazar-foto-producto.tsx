"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Camera, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { actualizarProductoLocal } from "@/hooks/useData";
import {
  MAX_FOTOS_PRODUCTO,
  agregarFoto,
  normalizarGaleria,
} from "@/lib/galeriaProducto";
import {
  AVISO_FOTO_VERTICAL,
  esFotoVertical,
  medirFoto,
} from "@/lib/fotosOrientacion";
import { subirImagenProducto } from "@/lib/storageProductos";
import type { Producto } from "@/types/models";

const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Acción de cámara de la tarjeta: agrega fotos a la galería sin borrar las
 * existentes. La primera sigue siendo la principal y el semáforo queda verde
 * porque la foto se acaba de subir.
 */
export function ReemplazarFotoProducto({
  producto,
  negocioId,
}: {
  producto: Producto;
  negocioId: string | null;
}) {
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);

  const elegir = () => {
    if (subiendo) return;
    input.current?.click();
  };

  const agregar = async (evento: ChangeEvent<HTMLInputElement>) => {
    const archivos = Array.from(evento.target.files ?? []);
    evento.target.value = "";
    if (archivos.length === 0) return;

    let galeria = normalizarGaleria(producto.imagenes, producto.imagen_url);
    if (galeria.length >= MAX_FOTOS_PRODUCTO) {
      toast({
        title: "Llegaste al máximo",
        description: `Un producto puede tener hasta ${MAX_FOTOS_PRODUCTO} fotos.`,
        tone: "error",
      });
      return;
    }

    setSubiendo(true);
    let subidas = 0;
    let guardadaLocal = false;
    let avisoOrientacion = false;

    try {
      for (const archivo of archivos) {
        if (galeria.length >= MAX_FOTOS_PRODUCTO) break;
        if (!archivo.type.startsWith("image/")) {
          toast({
            title: "Archivo no válido",
            description: "Elegí una imagen JPG, PNG o WebP.",
            tone: "error",
          });
          continue;
        }
        if (archivo.size > MAX_BYTES) {
          toast({
            title: "La foto es muy grande",
            description: "Usá una imagen de hasta 8 MB.",
            tone: "error",
          });
          continue;
        }

        const dimensiones = await medirFoto(archivo);
        if (
          dimensiones &&
          !esFotoVertical(dimensiones.ancho, dimensiones.alto)
        ) {
          avisoOrientacion = true;
        }

        const subida = await subirImagenProducto(archivo, negocioId);
        if (!subida.ok || !subida.url) {
          toast({
            title: "No pudimos subir una foto",
            description: subida.error ?? "Probá de nuevo en unos segundos.",
            tone: "error",
          });
          continue;
        }

        galeria = agregarFoto(galeria, subida.url);
        subidas += 1;
        if (subida.local) guardadaLocal = true;
      }

      if (subidas === 0) return;

      await actualizarProductoLocal(producto.id, {
        nombre: producto.nombre,
        categoria: producto.categoria,
        codigo: producto.codigo ?? null,
        descripcion: producto.descripcion ?? null,
        variantes: producto.variantes ?? [],
        etiquetas: producto.etiquetas ?? [],
        precio_oferta: producto.precio_oferta ?? null,
        guia_talles: producto.guia_talles ?? null,
        precio_costo: producto.precio_costo,
        precio_venta: producto.precio_venta,
        precio_cuotas: producto.precio_cuotas ?? null,
        cantidad_cuotas: producto.cantidad_cuotas ?? null,
        stock_actual: producto.stock_actual,
        imagen_url: galeria[0] ?? null,
        imagenes: galeria,
        foto_estado: "verde",
        foto_actualizada_en: new Date().toISOString(),
      });

      toast({
        title:
          subidas === 1 ? "Foto agregada" : `${subidas} fotos agregadas`,
        description: guardadaLocal
          ? "Se guardaron localmente; se subirán cuando configures Supabase."
          : "La galería se actualizó y la principal sigue primero.",
        tone: guardadaLocal ? "info" : "success",
      });
      if (avisoOrientacion) {
        toast({
          title: "Foto cuadrada u horizontal",
          description: AVISO_FOTO_VERTICAL,
          tone: "info",
        });
      }
    } catch (error) {
      toast({
        title: "No pudimos agregar las fotos",
        description:
          error instanceof Error ? error.message : "Probá de nuevo.",
        tone: "error",
      });
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        onClick={elegir}
        loading={subiendo}
        aria-label={`Agregar fotos de ${producto.nombre}`}
        title="Agregar fotos"
      >
        {subiendo ? (
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Camera className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        )}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        onChange={(evento) => void agregar(evento)}
        aria-label={`Agregar fotos de ${producto.nombre}`}
        className="sr-only"
        tabIndex={-1}
      />
    </>
  );
}
