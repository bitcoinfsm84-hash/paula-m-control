"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Camera, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { actualizarProductoLocal } from "@/hooks/useData";
import {
  eliminarImagenProductoAnterior,
  subirImagenProducto,
} from "@/lib/storageProductos";
import type { Producto } from "@/types/models";

const MAX_BYTES = 8 * 1024 * 1024;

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

  const reemplazar = async (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0] ?? null;
    evento.target.value = "";
    if (!archivo) return;

    if (!archivo.type.startsWith("image/")) {
      toast({ title: "Elegí una imagen válida", tone: "error" });
      return;
    }
    if (archivo.size > MAX_BYTES) {
      toast({ title: "La foto supera los 8 MB", tone: "error" });
      return;
    }

    setSubiendo(true);
    try {
      const subida = await subirImagenProducto(archivo, negocioId);
      if (!subida.ok || !subida.url) {
        toast({
          title: "No pudimos reemplazar la foto",
          description: subida.error,
          tone: "error",
        });
        return;
      }

      const anterior = producto.imagen_url;
      await actualizarProductoLocal(producto.id, {
        nombre: producto.nombre,
        categoria: producto.categoria,
        codigo: producto.codigo ?? null,
        descripcion: producto.descripcion ?? null,
        variantes: producto.variantes ?? [],
        precio_costo: producto.precio_costo,
        precio_venta: producto.precio_venta,
        stock_actual: producto.stock_actual,
        imagen_url: subida.url,
      });

      if (!subida.local && anterior) {
        void eliminarImagenProductoAnterior(anterior, negocioId);
      }

      toast({
        title: "Foto reemplazada",
        description: "La nueva imagen ya está en el catálogo.",
        tone: "success",
      });
    } catch (error) {
      toast({
        title: "No pudimos reemplazar la foto",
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
        aria-label={`Reemplazar foto de ${producto.nombre}`}
        title="Reemplazar foto"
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
        onChange={(evento) => void reemplazar(evento)}
        aria-label={`Subir nueva foto de ${producto.nombre}`}
        className="sr-only"
        tabIndex={-1}
      />
    </>
  );
}
