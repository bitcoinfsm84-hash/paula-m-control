"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { 
  ArrowLeft, 
  ShoppingBag, 
  User, 
  Calendar, 
  Check, 
  Plus, 
  Minus,
  Sparkles,
  AlertTriangle,
  UserPlus
} from "lucide-react";
import { MobileContainer } from "@/components/layout/MobileContainer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDate } from "@/lib/utils";
import { useClientes, useProductos, crearVentaACreditoLocal } from "@/hooks/useData";
import { calcularPlanCuotas } from "@/lib/cuotasCalculator";
import { NuevoClienteModal } from "@/components/clientes/NuevoClienteModal";
import type { FrecuenciaCuota } from "@/types/models";

export default function NuevaVentaPage() {
  const router = useRouter();
  const { clientes } = useClientes();
  const { productos } = useProductos();

  const [clienteId, setClienteId] = useState<string>("");
  const [productoId, setProductoId] = useState<string>("");
  const [cantidad, setCantidad] = useState<number>(1);
  const [frecuencia, setFrecuencia] = useState<FrecuenciaCuota>("semanal");
  const [cantidadCuotas, setCantidadCuotas] = useState<number>(4);
  const [saltarDomingos, setSaltarDomingos] = useState<boolean>(true);
  const [recargoPorcentaje, setRecargoPorcentaje] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isClienteModalOpen, setIsClienteModalOpen] = useState(false);

  // Auto-seleccionar primer cliente y producto si aún no se seleccionó
  React.useEffect(() => {
    if (!clienteId && clientes.length > 0) {
      setClienteId(clientes[0].id);
    }
  }, [clientes, clienteId]);

  React.useEffect(() => {
    if (!productoId && productos.length > 0) {
      setProductoId(productos[0].id);
    }
  }, [productos, productoId]);

  const selectedProduct = useMemo(
    () => productos.find((p) => p.id === productoId),
    [productos, productoId]
  );

  const precioBase = useMemo(() => {
    if (!selectedProduct) return 0;
    return selectedProduct.precio_venta * cantidad;
  }, [selectedProduct, cantidad]);

  const totalCalculado = useMemo(() => {
    if (precioBase <= 0) return 0;
    if (recargoPorcentaje <= 0) return precioBase;
    return Math.round(precioBase * (1 + recargoPorcentaje / 100));
  }, [precioBase, recargoPorcentaje]);

  // Cálculo algorítmico reactivo del plan de cuotas
  const cuotasCalculadas = useMemo(() => {
    if (totalCalculado <= 0) return [];
    return calcularPlanCuotas({
      total: totalCalculado,
      cantidadCuotas,
      frecuencia,
      saltarDomingos,
      fechaInicio: new Date(),
    });
  }, [totalCalculado, cantidadCuotas, frecuencia, saltarDomingos]);

  const handleCrearVenta = async () => {
    if (!clienteId || !selectedProduct || totalCalculado <= 0) {
      alert("Por favor selecciona una clienta y un producto válido.");
      return;
    }

    if (selectedProduct.stock_actual < cantidad) {
      alert("El producto no tiene suficiente stock disponible.");
      return;
    }

    try {
      setIsSubmitting(true);
      await crearVentaACreditoLocal({
        clienteId,
        productoId: selectedProduct.id,
        productoNombre: selectedProduct.nombre,
        cantidad,
        precioUnitario: selectedProduct.precio_venta,
        frecuencia,
        cuotas: cuotasCalculadas,
        notas: `${selectedProduct.nombre} (${cantidad} unid)`,
      });

      router.push("/ventas");
    } catch (err) {
      console.error("Error al registrar venta:", err);
      alert("Hubo un error al registrar la venta a crédito.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <MobileContainer>
      {/* Cabecera */}
      <div className="sticky top-0 z-30 bg-background/95 backdrop-blur-md border-b border-border px-4 py-3 safe-pt flex items-center justify-between">
        <Link href="/ventas">
          <Button variant="ghost" size="sm" className="h-9 px-2 gap-1 -ml-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4" />
            <span>Volver</span>
          </Button>
        </Link>
        <span className="text-xs font-semibold text-foreground">Nueva Venta a Crédito</span>
        <div className="w-9" />
      </div>

      <div className="p-4 space-y-4">
        {/* 1. Seleccionar Clienta */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <User className="w-4 h-4 text-primary" />
              1. Seleccionar Clienta *
            </label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsClienteModalOpen(true)}
              className="h-7 text-xs text-primary font-bold gap-1"
            >
              <UserPlus className="w-3.5 h-3.5" />
              + Nueva
            </Button>
          </div>

          {clientes.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed text-center">
              <p className="text-xs text-muted-foreground mb-2">No tienes clientas registradas.</p>
              <Button size="sm" onClick={() => setIsClienteModalOpen(true)}>
                Crear Clienta
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto pr-1">
              {clientes.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setClienteId(c.id)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                    clienteId === c.id
                      ? "border-primary bg-primary/5 text-primary ring-1 ring-primary"
                      : "border-border hover:bg-slate-50 dark:hover:bg-slate-900"
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-foreground">{c.nombre}</p>
                    <p className="text-xs text-muted-foreground">{c.telefono || "Sin teléfono"}</p>
                  </div>
                  {clienteId === c.id && (
                    <div className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Seleccionar Producto */}
        <div className="space-y-2 pt-2">
          <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <ShoppingBag className="w-4 h-4 text-primary" />
            2. Seleccionar Producto *
          </label>

          {productos.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed text-center">
              <p className="text-xs text-muted-foreground mb-2">No hay productos en catálogo.</p>
              <Link href="/productos">
                <Button size="sm">Ir a Catálogo</Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {productos.map((p) => {
                const sinStock = p.stock_actual <= 0;
                return (
                  <div
                    key={p.id}
                    onClick={() => !sinStock && setProductoId(p.id)}
                    className={`p-3 rounded-xl border transition-all flex items-center justify-between ${
                      sinStock
                        ? "opacity-50 cursor-not-allowed bg-slate-50 dark:bg-slate-900"
                        : "cursor-pointer"
                    } ${
                      productoId === p.id
                        ? "border-primary bg-primary/5 ring-1 ring-primary"
                        : "border-border hover:bg-slate-50 dark:hover:bg-slate-900"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-foreground">{p.nombre}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        Stock disponible: 
                        <span className={`font-semibold ${p.stock_actual <= 2 ? "text-amber-600" : "text-foreground"}`}>
                          {p.stock_actual} unid
                        </span>
                        {sinStock && <Badge variant="destructive" className="ml-1 text-[9px] py-0">Agotado</Badge>}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-extrabold text-foreground">
                        {formatCurrency(p.precio_venta)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Configuración de Cuotas y Frecuencia */}
        <div className="space-y-3 pt-2">
          <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-primary" />
            3. Plan de Cuotas
          </label>

          {/* Selector de Recargo por Cuotas */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">Recargo por Crédito:</span>
              <span className="font-bold text-primary">
                {recargoPorcentaje === 0
                  ? "0% (Precio Contado)"
                  : `+${recargoPorcentaje}% (+$ ${Math.round(totalCalculado - precioBase).toLocaleString("es-AR")})`}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {[0, 10, 15, 20].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setRecargoPorcentaje(pct)}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    recargoPorcentaje === pct
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-background border border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {pct === 0 ? "Contado" : `+${pct}%`}
                </button>
              ))}
            </div>
          </div>

          {/* Selector de frecuencia */}
          <div className="grid grid-cols-4 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {(["diario", "semanal", "quincenal", "mensual"] as const).map((freq) => (
              <button
                key={freq}
                type="button"
                onClick={() => setFrecuencia(freq)}
                className={`py-2 rounded-lg text-xs font-semibold capitalize transition-all ${
                  frecuencia === freq
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {freq}
              </button>
            ))}
          </div>

          {/* Cantidad de cuotas */}
          <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-border">
            <div>
              <p className="text-xs font-bold text-foreground">Cantidad de Cuotas</p>
              <p className="text-[11px] text-muted-foreground">
                Total venta: <span className="font-semibold text-primary">{formatCurrency(totalCalculado)}</span>
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                size="icon"
                variant="outline"
                className="w-8 h-8 rounded-lg"
                onClick={() => setCantidadCuotas(Math.max(1, cantidadCuotas - 1))}
              >
                <Minus className="w-3.5 h-3.5" />
              </Button>
              <span className="text-base font-extrabold text-foreground min-w-[1.5rem] text-center">
                {cantidadCuotas}
              </span>
              <Button
                size="icon"
                variant="outline"
                className="w-8 h-8 rounded-lg"
                onClick={() => setCantidadCuotas(cantidadCuotas + 1)}
              >
                <Plus className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* Switch: Saltar Domingos */}
          <div
            onClick={() => setSaltarDomingos(!saltarDomingos)}
            className="flex items-center justify-between p-3 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 cursor-pointer"
          >
            <div>
              <p className="text-xs font-bold text-foreground">Saltar Domingos</p>
              <p className="text-[11px] text-muted-foreground">
                Mover vencimientos de domingos automáticamente al lunes
              </p>
            </div>
            <div
              className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                saltarDomingos ? "bg-primary" : "bg-slate-300 dark:bg-slate-700"
              }`}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                  saltarDomingos ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </div>
          </div>
        </div>

        {/* 4. Previsualización del Calendario de Vencimientos */}
        {cuotasCalculadas.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-foreground flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                Cronograma de Cuotas a Generar
              </span>
              <span className="text-xs font-extrabold text-foreground">
                Total: {formatCurrency(totalCalculado)}
              </span>
            </div>

            <Card className="border-border overflow-hidden">
              <div className="divide-y divide-border/60 max-h-48 overflow-y-auto">
                {cuotasCalculadas.map((c) => (
                  <div
                    key={c.numeroCuota}
                    className="p-2.5 px-3 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold flex items-center justify-center">
                        {c.numeroCuota}
                      </span>
                      <span className="font-semibold text-foreground">
                        Vence: {formatDate(c.fechaVencimiento)}
                      </span>
                    </div>
                    <span className="font-extrabold text-foreground">
                      {formatCurrency(c.monto)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* Botón de Confirmación */}
        <div className="pt-2">
          <Button
            size="lg"
            onClick={handleCrearVenta}
            disabled={isSubmitting || !clienteId || !selectedProduct || totalCalculado <= 0}
            className="w-full text-sm font-bold shadow-md bg-emerald-600 hover:bg-emerald-700 h-12"
          >
            {isSubmitting ? "Creando Venta..." : `Confirmar Venta (${formatCurrency(totalCalculado)})`}
          </Button>
        </div>
      </div>

      <NuevoClienteModal
        isOpen={isClienteModalOpen}
        onClose={() => setIsClienteModalOpen(false)}
        onSuccess={(nuevo) => setClienteId(nuevo.id)}
      />
    </MobileContainer>
  );
}
