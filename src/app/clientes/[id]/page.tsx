"use client";

import React, { use, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/db/dexie";
import { 
  ArrowLeft, 
  Phone, 
  MessageCircle, 
  MapPin, 
  ShoppingBag, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  Plus
} from "lucide-react";
import { MobileContainer } from "@/components/layout/MobileContainer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDate } from "@/lib/utils";
import { RegistrarPagoModal } from "@/components/cobros/RegistrarPagoModal";
import type { Cuota } from "@/types/models";

export default function ClienteDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const unwrappedParams = use(params);
  const clienteId = unwrappedParams.id;
  const [selectedCuota, setSelectedCuota] = useState<(Cuota & { clienteNombre?: string; clienteTelefono?: string; totalCuotas?: number }) | null>(null);

  // Consulta reactiva del cliente, sus compras y sus cuotas
  const clienteData = useLiveQuery(async () => {
    const cliente = await db.clientes.get(clienteId);
    if (!cliente) return null;

    const ventas = await db.ventas.where("cliente_id").equals(clienteId).reverse().sortBy("created_at");
    const ventaIds = ventas.map((v) => v.id);

    const todasCuotas = await db.cuotas.where("venta_id").anyOf(ventaIds).toArray();
    
    // Agrupar cuotas por venta
    const ventasConCuotas = ventas.map((v) => {
      const cuotas = todasCuotas
        .filter((c) => c.venta_id === v.id)
        .sort((a, b) => a.numero_cuota - b.numero_cuota);
      return { ...v, cuotas };
    });

    let deudaTotal = 0;
    let totalComprado = 0;

    for (const v of ventas) {
      totalComprado += v.total;
    }

    for (const c of todasCuotas) {
      if (c.estado !== "pagada") {
        deudaTotal += (c.monto - (c.monto_pagado || 0));
      }
    }

    return {
      cliente,
      ventas: ventasConCuotas,
      deudaTotal,
      totalComprado,
    };
  }, [clienteId]);

  if (!clienteData) {
    return (
      <MobileContainer>
        <div className="p-6 text-center text-muted-foreground">
          Cargando ficha de clienta...
        </div>
      </MobileContainer>
    );
  }

  const { cliente, ventas, deudaTotal, totalComprado } = clienteData;

  return (
    <MobileContainer>
      {/* Cabecera */}
      <div className="sticky top-0 z-30 bg-background/95 backdrop-blur-md border-b border-border px-4 py-3 safe-pt flex items-center justify-between">
        <Link href="/clientes">
          <Button variant="ghost" size="sm" className="h-9 px-2 gap-1 -ml-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4" />
            <span>Clientas</span>
          </Button>
        </Link>
        <span className="text-xs font-semibold text-muted-foreground">Ficha de Clienta</span>
        <div className="w-9" />
      </div>

      <div className="p-4 space-y-4">
        {/* Tarjeta de perfil principal */}
        <Card className="border-border shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-foreground">
                  {cliente.nombre}
                </h2>
                {cliente.direccion && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span>{cliente.direccion}</span>
                  </div>
                )}
              </div>
              <Badge variant={deudaTotal > 0 ? "warning" : "success"} className="text-xs">
                {deudaTotal > 0 ? "Con Saldo" : "Al día"}
              </Badge>
            </div>

            {cliente.notas && (
              <div className="mt-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-foreground">Nota: </span>
                {cliente.notas}
              </div>
            )}

            {/* Accesos rápidos */}
            <div className="grid grid-cols-2 gap-2 mt-4">
              {cliente.telefono ? (
                <>
                  <a
                    href={`https://wa.me/${cliente.telefono.replace(/[^0-9]/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-all active:scale-95 shadow-sm"
                  >
                    <MessageCircle className="w-4 h-4" />
                    WhatsApp
                  </a>
                  <a
                    href={`tel:${cliente.telefono}`}
                    className="flex items-center justify-center gap-2 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-foreground font-semibold text-xs transition-all active:scale-95"
                  >
                    <Phone className="w-4 h-4" />
                    Llamar
                  </a>
                </>
              ) : (
                <div className="col-span-2 text-center text-xs text-muted-foreground py-1">
                  Sin teléfono registrado
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Resumen Financiero */}
        <div className="grid grid-cols-2 gap-3">
          <Card className="bg-red-50/40 border-red-200/70 dark:bg-red-950/20">
            <CardContent className="p-3.5">
              <p className="text-xs text-red-700 dark:text-red-400 font-medium">Deuda Pendiente</p>
              <h3 className="text-xl font-extrabold text-red-900 dark:text-red-200 mt-0.5">
                {formatCurrency(deudaTotal)}
              </h3>
              <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">Saldo actual</p>
            </CardContent>
          </Card>

          <Card className="bg-slate-50 border-slate-200/80 dark:bg-slate-900">
            <CardContent className="p-3.5">
              <p className="text-xs text-muted-foreground font-medium">Histórico Comprado</p>
              <h3 className="text-xl font-extrabold text-foreground mt-0.5">
                {formatCurrency(totalComprado)}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">{ventas.length} venta(s)</p>
            </CardContent>
          </Card>
        </div>

        {/* Historial de Compras y Plan de Cuotas */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-primary" />
              Compras & Cuotas
            </h3>
            <Link href="/ventas/nueva">
              <Button size="sm" variant="outline" className="h-8 text-xs font-semibold gap-1">
                + Nueva Venta
              </Button>
            </Link>
          </div>

          {ventas.length === 0 ? (
            <Card className="p-6 text-center border-dashed">
              <p className="text-xs text-muted-foreground">Esta clienta aún no tiene compras registradas.</p>
            </Card>
          ) : (
            ventas.map((venta) => (
              <Card key={venta.id} className="border-border overflow-hidden">
                <div className="bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 border-b border-border flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-foreground">
                      Compra del {formatDate(venta.fecha)}
                    </span>
                    <p className="text-[11px] text-muted-foreground">
                      {venta.notas || "Venta a crédito"}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-extrabold text-foreground">
                      {formatCurrency(venta.total)}
                    </span>
                    <p className="text-[10px] text-muted-foreground capitalize">
                      {venta.frecuencia_cuotas}
                    </p>
                  </div>
                </div>

                {/* Lista de cuotas de esta venta */}
                <div className="divide-y divide-border/60">
                  {venta.cuotas.map((cuota) => (
                    <div
                      key={cuota.id}
                      className="p-3 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        {cuota.estado === "pagada" ? (
                          <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center flex-shrink-0">
                            <CheckCircle2 className="w-4 h-4" />
                          </div>
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center flex-shrink-0">
                            <Clock className="w-4 h-4" />
                          </div>
                        )}
                        <div>
                          <p className="font-semibold text-foreground">
                            Cuota {cuota.numero_cuota} de {venta.cuotas.length}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            Vence: {formatDate(cuota.fecha_vencimiento)}
                            {cuota.fecha_pago && ` • Pagó: ${formatDate(cuota.fecha_pago)}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-bold text-foreground">
                          {formatCurrency(cuota.monto)}
                        </span>
                        {cuota.estado === "pagada" ? (
                          <Badge variant="success" className="text-[10px] py-0 px-1.5 h-5">
                            Pagada
                          </Badge>
                        ) : (
                          <Button
                            size="sm"
                            className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700"
                            onClick={() => setSelectedCuota({
                              ...cuota,
                              clienteNombre: cliente.nombre,
                              clienteTelefono: cliente.telefono || undefined,
                              totalCuotas: venta.cuotas.length,
                            })}
                          >
                            Cobrar
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))
          )}
        </div>
      </div>

      {/* Modal de cobro instantáneo */}
      <RegistrarPagoModal
        cuota={selectedCuota}
        onClose={() => setSelectedCuota(null)}
      />
    </MobileContainer>
  );
}
