"use client";

import React, { useState } from "react";
import { X, PackagePlus, DollarSign, Layers, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { crearProductoLocal } from "@/hooks/useData";

interface NuevoProductoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const CATEGORIAS_DEFAULT = [
  "Ropa",
  "Calzado",
  "Perfumería & Cosméticos",
  "Lencería",
  "Accesorios & Carteras",
  "Bazar & Hogar",
];

export function NuevoProductoModal({
  isOpen,
  onClose,
  onSuccess,
}: NuevoProductoModalProps) {
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState("Ropa");
  const [precioCosto, setPrecioCosto] = useState<number | "">("");
  const [precioVenta, setPrecioVenta] = useState<number | "">("");
  const [stockActual, setStockActual] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || !precioVenta) return;

    try {
      setIsSubmitting(true);
      await crearProductoLocal({
        nombre: nombre.trim(),
        categoria,
        precio_costo: Number(precioCosto) || 0,
        precio_venta: Number(precioVenta),
        stock_actual: Number(stockActual) || 0,
        imagen_url: null,
      });

      // Limpiar formulario
      setNombre("");
      setPrecioCosto("");
      setPrecioVenta("");
      setStockActual(1);

      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      console.error("Error al crear producto:", err);
      alert("No se pudo guardar el producto.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-background rounded-t-3xl sm:rounded-3xl border border-border shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <PackagePlus className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-sm text-foreground">
              Nuevo Producto
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-muted-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">
              Nombre del Producto *
            </label>
            <Input
              required
              placeholder="Ej. Vestido Floreado Talle M"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="h-11"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">
              Categoría
            </label>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-1">
              {CATEGORIAS_DEFAULT.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoria(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    categoria === cat
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-slate-100 dark:bg-slate-800 text-muted-foreground"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Precio Costo ($)
              </label>
              <Input
                type="number"
                placeholder="0"
                value={precioCosto}
                onChange={(e) => setPrecioCosto(e.target.value === "" ? "" : Number(e.target.value))}
                className="h-11"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Precio Venta ($) *
              </label>
              <Input
                required
                type="number"
                placeholder="0"
                value={precioVenta}
                onChange={(e) => setPrecioVenta(e.target.value === "" ? "" : Number(e.target.value))}
                className="h-11 font-bold"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-muted-foreground" />
              Stock Inicial
            </label>
            <Input
              type="number"
              min="0"
              value={stockActual}
              onChange={(e) => setStockActual(Math.max(0, Number(e.target.value)))}
              className="h-11"
            />
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              disabled={isSubmitting || !nombre.trim() || !precioVenta}
              className="w-full h-11 text-sm font-bold bg-primary hover:bg-primary/90 shadow-sm gap-1.5"
            >
              <Check className="w-4 h-4" />
              {isSubmitting ? "Guardando..." : "Guardar Producto en Catálogo"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
