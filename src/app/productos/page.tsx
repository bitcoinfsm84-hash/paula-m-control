"use client";

import React, { useState } from "react";
import { 
  Package, 
  Search, 
  Plus, 
  AlertTriangle,
  ImageIcon,
  PackagePlus
} from "lucide-react";
import { MobileContainer } from "@/components/layout/MobileContainer";
import { AppHeader } from "@/components/layout/AppHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { useProductos } from "@/hooks/useData";
import { NuevoProductoModal } from "@/components/productos/NuevoProductoModal";

const CATEGORIAS = [
  "Todos",
  "Ropa",
  "Calzado",
  "Perfumería & Cosméticos",
  "Lencería",
  "Accesorios & Carteras",
  "Bazar & Hogar",
];

export default function ProductosPage() {
  const { productos, isLoading } = useProductos();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategoria, setSelectedCategoria] = useState("Todos");
  const [isModalOpen, setIsModalOpen] = useState(false);

  const filteredProductos = productos.filter((p) => {
    const matchesSearch = p.nombre
      .toLowerCase()
      .includes(searchTerm.toLowerCase());
    const matchesCategory =
      selectedCategoria === "Todos" || p.categoria === selectedCategoria;
    return matchesSearch && matchesCategory;
  });

  return (
    <MobileContainer>
      <AppHeader
        title="Catálogo & Stock"
        subtitle={`${productos.length} productos en inventario`}
        action={
          <Button 
            size="sm" 
            onClick={() => setIsModalOpen(true)}
            className="h-9 gap-1 font-semibold"
          >
            <Plus className="w-4 h-4" />
            Producto
          </Button>
        }
      />

      <div className="p-4 space-y-3">
        {/* Buscador */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Buscar producto por nombre..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 h-11 bg-slate-50 dark:bg-slate-900 border-border"
          />
        </div>

        {/* Filtros de Categorías horizontales */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
          {CATEGORIAS.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategoria(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                selectedCategoria === cat
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800 text-muted-foreground hover:text-foreground"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Lista de productos */}
        {filteredProductos.length === 0 ? (
          <Card className="p-8 text-center border-dashed">
            <Package className="w-10 h-10 text-muted-foreground mx-auto mb-2 opacity-40" />
            <h4 className="font-bold text-sm text-foreground">
              {searchTerm ? "Sin coincidencias" : "Aún no tienes productos"}
            </h4>
            <p className="text-xs text-muted-foreground mt-1 mb-4">
              {searchTerm ? "Prueba con otra palabra clave." : "Crea tu primer producto para controlar stock y venderlo a crédito."}
            </p>
            <Button 
              size="sm" 
              onClick={() => setIsModalOpen(true)}
              className="gap-1.5"
            >
              <PackagePlus className="w-4 h-4" />
              Nuevo Producto
            </Button>
          </Card>
        ) : (
          <div className="space-y-2.5 pt-1">
            {filteredProductos.map((producto) => {
              const ganancia = producto.precio_venta - producto.precio_costo;
              const margenPct = producto.precio_venta > 0 
                ? Math.round((ganancia / producto.precio_venta) * 100)
                : 0;
              const isLowStock = producto.stock_actual <= 2;

              return (
                <Card
                  key={producto.id}
                  className="border-border hover:border-primary/50 transition-all duration-150 overflow-hidden"
                >
                  <div className="p-3.5 flex gap-3">
                    {/* Foto o Icono */}
                    <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center flex-shrink-0 text-slate-400 border border-border">
                      <ImageIcon className="w-6 h-6 stroke-1" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-1">
                        <h4 className="font-bold text-sm text-foreground truncate">
                          {producto.nombre}
                        </h4>
                        <Badge
                          variant={isLowStock ? "destructive" : "secondary"}
                          className="text-[10px] py-0 px-1.5 h-4 flex-shrink-0 gap-1"
                        >
                          {isLowStock && <AlertTriangle className="w-2.5 h-2.5" />}
                          Stock: {producto.stock_actual}
                        </Badge>
                      </div>

                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {producto.categoria}
                      </p>

                      <div className="flex items-center justify-between mt-2 pt-1">
                        <div>
                          <span className="text-base font-extrabold text-foreground">
                            {formatCurrency(producto.precio_venta)}
                          </span>
                          {producto.precio_costo > 0 && (
                            <span className="text-[10px] text-muted-foreground ml-1.5">
                              (Costo: {formatCurrency(producto.precio_costo)})
                            </span>
                          )}
                        </div>

                        {margenPct > 0 && (
                          <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded">
                            +{margenPct}% margen
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <NuevoProductoModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </MobileContainer>
  );
}
