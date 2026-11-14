"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Monograma } from "@/components/productos/Monograma";
import {
  actualizarProductoLocal,
  crearProductoLocal,
} from "@/hooks/useData";
import { CATEGORIAS_PRODUCTO } from "@/lib/constants";
import { formatMoney } from "@/lib/format";
import type { Producto } from "@/types/models";

interface NuevoProductoModalProps {
  open: boolean;
  onClose: () => void;
  /** Si viene un producto, el formulario edita en vez de crear. */
  producto?: Producto | null;
  onSuccess?: (producto: Producto) => void;
}

const CATEGORIA_INICIAL = CATEGORIAS_PRODUCTO[0] ?? "Ropa";

function numeroDe(valor: string): number {
  const limpio = valor.replace(",", ".");
  const numero = Number(limpio);
  return Number.isFinite(numero) ? numero : 0;
}

function mensajeDeError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Probá de nuevo en unos segundos.";
}

export function NuevoProductoModal({
  open,
  onClose,
  producto,
  onSuccess,
}: NuevoProductoModalProps) {
  const { toast } = useToast();
  const esEdicion = Boolean(producto);

  const [nombre, setNombre] = useState(producto?.nombre ?? "");
  const [categoria, setCategoria] = useState(producto?.categoria ?? CATEGORIA_INICIAL);
  const [descripcion, setDescripcion] = useState(producto?.descripcion ?? "");
  const [costo, setCosto] = useState(
    producto ? String(producto.precio_costo) : "",
  );
  const [precioVenta, setPrecioVenta] = useState(
    producto ? String(producto.precio_venta) : "",
  );
  const [stock, setStock] = useState(
    producto ? String(producto.stock_actual) : "1",
  );
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const costoNumero = numeroDe(costo);
  const ventaNumero = numeroDe(precioVenta);
  const stockNumero = Math.floor(numeroDe(stock));

  // Un producto viejo pudo quedar con una categoría que ya no está en la lista:
  // se agrega para no perderla al editar.
  const opcionesCategoria =
    producto && !CATEGORIAS_PRODUCTO.includes(producto.categoria)
      ? [producto.categoria, ...CATEGORIAS_PRODUCTO]
      : CATEGORIAS_PRODUCTO;

  const margen =
    ventaNumero > 0
      ? Math.round(((ventaNumero - costoNumero) / ventaNumero) * 100)
      : 0;
  const ganancia = ventaNumero - costoNumero;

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
    if (ventaNumero <= 0) {
      setError("El precio de venta tiene que ser mayor a cero.");
      return;
    }
    if (costoNumero < 0) {
      setError("El costo no puede ser negativo.");
      return;
    }
    if (stockNumero < 0) {
      setError("El stock no puede ser negativo.");
      return;
    }

    setError("");
    setGuardando(true);

    const datos = {
      nombre: nombre.trim(),
      categoria,
      descripcion: descripcion.trim() || null,
      precio_costo: costoNumero,
      precio_venta: ventaNumero,
      stock_actual: stockNumero,
      imagen_url: producto?.imagen_url ?? null,
    };

    try {
      const guardado = producto
        ? await actualizarProductoLocal(producto.id, datos)
        : await crearProductoLocal(datos);

      toast({
        title: esEdicion ? "Producto actualizado" : "Producto agregado",
        description: `${guardado.nombre} · ${formatMoney(guardado.precio_venta)}`,
        tone: "success",
      });

      onSuccess?.(guardado);
      onClose();
    } catch (fallo) {
      toast({
        title: "No pudimos guardar el producto",
        description: mensajeDeError(fallo),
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
      title={esEdicion ? "Editar producto" : "Nuevo producto"}
      description={
        esEdicion
          ? "Los cambios se aplican al catálogo y a las próximas ventas."
          : "Sumá lo que vendés para controlar stock, costo y margen."
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" form="form-producto" loading={guardando}>
            {guardando
              ? "Guardando…"
              : esEdicion
                ? "Guardar cambios"
                : "Agregar al catálogo"}
          </Button>
        </div>
      }
    >
      <form id="form-producto" onSubmit={guardar} className="space-y-4">
        <div className="flex items-center gap-3 rounded-md border border-line bg-surface-2/50 px-3 py-3">
          <Monograma nombre={nombre || "Nuevo producto"} size={48} />
          <p className="text-sm text-ink-3">
            El catálogo muestra las iniciales del producto; no hace falta subir una
            foto.
          </p>
        </div>

        <Field label="Nombre del producto" htmlFor="producto-nombre" required>
          <Input
            id="producto-nombre"
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
            placeholder="Ej. Vestido floreado talle M"
            autoComplete="off"
            required
          />
        </Field>

        <Field label="Categoría" htmlFor="producto-categoria">
          <Select
            id="producto-categoria"
            value={categoria}
            onChange={(evento) => setCategoria(evento.target.value)}
          >
            {opcionesCategoria.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Descripción para el catálogo (opcional)"
          htmlFor="producto-descripcion"
          hint="Se muestra en la ficha pública del producto. Si la dejás vacía, el catálogo usa la categoría."
        >
          <Textarea
            id="producto-descripcion"
            value={descripcion}
            onChange={(evento) => setDescripcion(evento.target.value)}
            placeholder="Ej. Vestido largo de gasa, talle M, disponible en negro y rosa."
            rows={3}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Precio de costo" htmlFor="producto-costo" hint="Opcional">
            <Input
              id="producto-costo"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={costo}
              onChange={(evento) => setCosto(evento.target.value)}
              placeholder="0"
            />
          </Field>

          <Field label="Precio de venta" htmlFor="producto-venta" required>
            <Input
              id="producto-venta"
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
        </div>

        <Field label="Stock actual" htmlFor="producto-stock">
          <Input
            id="producto-stock"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={stock}
            onChange={(evento) => setStock(evento.target.value)}
          />
        </Field>

        {ventaNumero > 0 ? (
          <p className="rounded-md border border-line bg-surface-2/50 px-3 py-2 text-sm text-ink-2 tabular">
            Margen del <span className="font-semibold text-ink">{margen}%</span> ·{" "}
            {formatMoney(ganancia)} de ganancia por unidad
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft/50 px-3 py-2 text-sm text-danger"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            {error}
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}
