"use client";

import { useEffect, useState, type FormEvent } from "react";
import { PackagePlus } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { crearProductoLocal } from "@/hooks/useData";
import { formatMoney } from "@/lib/format";
import type { Producto } from "@/types/models";

interface ProductoRapidoModalProps {
  open: boolean;
  onClose: () => void;
  /** Producto recién creado: la venta lo agrega automáticamente. */
  onCreado: (producto: Producto) => void;
}

function numeroDe(valor: string): number {
  const numero = Number(valor.replace(",", "."));
  return Number.isFinite(numero) ? numero : 0;
}

/**
 * Alta express de producto desde la pantalla de venta.
 * Sólo pide nombre, precio de venta y stock: lo mínimo para cerrar la venta
 * sin salir del flujo. Se guarda en el catálogo con categoría "General".
 */
export function ProductoRapidoModal({
  open,
  onClose,
  onCreado,
}: ProductoRapidoModalProps) {
  const { toast } = useToast();
  const [nombre, setNombre] = useState("");
  const [precioVenta, setPrecioVenta] = useState("");
  const [stock, setStock] = useState("1");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  // Cada apertura arranca limpia.
  useEffect(() => {
    if (!open) return;
    setNombre("");
    setPrecioVenta("");
    setStock("1");
    setError("");
    setGuardando(false);
  }, [open]);

  const precioNumero = numeroDe(precioVenta);
  const stockNumero = Math.max(0, Math.floor(numeroDe(stock)));

  const cerrar = () => {
    if (guardando) return;
    onClose();
  };

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();

    if (nombre.trim().length < 2) {
      setError("Escribí el nombre del producto.");
      return;
    }
    if (precioNumero <= 0) {
      setError("El precio de venta tiene que ser mayor a cero.");
      return;
    }

    setError("");
    setGuardando(true);
    try {
      const producto = await crearProductoLocal({
        nombre: nombre.trim(),
        categoria: "General",
        precio_costo: 0,
        precio_venta: precioNumero,
        stock_actual: stockNumero,
        imagen_url: null,
      });

      toast({
        title: "Producto creado",
        description: `${producto.nombre} · ${formatMoney(producto.precio_venta)} · ya está en la venta.`,
        tone: "success",
      });

      onCreado(producto);
      onClose();
    } catch (fallo) {
      toast({
        title: "No pudimos crear el producto",
        description:
          fallo instanceof Error && fallo.message
            ? fallo.message
            : "Probá de nuevo en unos segundos.",
        tone: "error",
      });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={cerrar}
      title="Producto rápido"
      description="Se guarda en el catálogo y se agrega a esta venta."
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" form="form-producto-rapido" loading={guardando}>
            {guardando ? "Creando…" : "Crear y agregar"}
          </Button>
        </div>
      }
    >
      <form
        id="form-producto-rapido"
        onSubmit={guardar}
        className="space-y-4"
      >
        <div className="flex items-start gap-2 rounded-md border border-accent/30 bg-accent-soft/50 px-3 py-2.5 text-sm text-accent">
          <PackagePlus
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={2}
            aria-hidden="true"
          />
          <p>
            Sólo lo esencial: podés completar costo, categoría o foto después
            desde el catálogo.
          </p>
        </div>

        <Field label="Nombre" htmlFor="rapido-nombre" required>
          <Input
            id="rapido-nombre"
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
            placeholder="Ej. Blusa de seda talle M"
            autoComplete="off"
            autoFocus
            required
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Precio de venta" htmlFor="rapido-precio" required>
            <Input
              id="rapido-precio"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={precioVenta}
              onChange={(evento) => setPrecioVenta(evento.target.value)}
              placeholder="0"
              required
            />
          </Field>
          <Field label="Stock inicial" htmlFor="rapido-stock">
            <Input
              id="rapido-stock"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={stock}
              onChange={(evento) => setStock(evento.target.value)}
            />
          </Field>
        </div>

        {error ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}
