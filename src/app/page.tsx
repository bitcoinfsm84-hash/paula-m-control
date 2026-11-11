"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { 
  TrendingUp, 
  Wallet, 
  AlertCircle, 
  Plus, 
  CheckCircle2, 
  Phone, 
  MessageCircle, 
  Calendar,
  Sparkles,
  RefreshCw,
  PartyPopper
} from "lucide-react";
import { MobileContainer } from "@/components/layout/MobileContainer";
import { AppHeader } from "@/components/layout/AppHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { useRadarDelDia } from "@/hooks/useData";
import { seedInitialDataIfNeeded } from "@/db/seedLocalData";
import { RegistrarPagoModal } from "@/components/cobros/RegistrarPagoModal";
import { NuevoClienteModal } from "@/components/clientes/NuevoClienteModal";
import type { Cuota } from "@/types/models";

export default function RadarDelDiaPage() {
  const { radar, isLoading } = useRadarDelDia();
  const [selectedCuota, setSelectedCuota] = useState<(Cuota & { clienteNombre?: string; clienteTelefono?: string; totalCuotas?: number }) | null>(null);
  const [isClienteModalOpen, setIsClienteModalOpen] = useState(false);

  // Inicializar datos demo si la base local está vacía
  useEffect(() => {
    seedInitialDataIfNeeded().catch(console.error);
  }, []);

  return (
    <MobileContainer>
      <AppHeader
        title="Radar del Día"
        subtitle={new Intl.DateTimeFormat("es-AR", {
          weekday: "long",
          day: "numeric",
          month: "long",
        }).format(new Date())}
        action={
          <Link href="/ventas/nueva">
            <Button size="sm" className="h-9 gap-1 shadow-sm font-semibold">
              <Plus className="w-4 h-4" />
              Nueva Venta
            </Button>
          </Link>
        }
      />

      <div className="p-4 space-y-4">
        {/* Banner de saludo & Objetivo de cobro */}
        <div className="bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white rounded-3xl p-5 shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 -mr-6 -mt-6 w-32 h-32 bg-white/10 rounded-full blur-2xl pointer-events-none" />
          
          <div className="flex items-center gap-1.5 text-emerald-100 text-xs font-medium mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Objetivo de Cobro Hoy</span>
          </div>

          <div className="mt-2">
            <p className="text-xs text-emerald-100 font-medium">Total por cobrar hoy</p>
            <h2 className="text-3xl font-extrabold tracking-tight mt-0.5">
              {formatCurrency(radar.aCobrarHoy)}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-white/15">
            <div>
              <p className="text-[11px] text-emerald-200">Ya cobrado hoy</p>
              <p className="text-sm font-bold text-white">
                {formatCurrency(radar.cobradoHoy)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-emerald-200">Total en cartera</p>
              <p className="text-sm font-bold text-white">
                {formatCurrency(radar.carteraTotal)}
              </p>
            </div>
          </div>
        </div>

        {/* Tarjetas secundarias de métricas */}
        <div className="grid grid-cols-2 gap-3">
          <Card className="border-amber-200/80 bg-amber-50/40 dark:bg-amber-950/20">
            <CardContent className="p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-amber-800 dark:text-amber-300 font-medium">
                  Atrasadas
                </span>
                <AlertCircle className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-lg font-bold text-amber-900 dark:text-amber-200 mt-1">
                {formatCurrency(radar.cuotasAtrasadasMonto)}
              </p>
              <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
                {radar.atrasadasCount} cuota(s) vencida(s)
              </p>
            </CardContent>
          </Card>

          <Card className="border-emerald-200/80 bg-emerald-50/40 dark:bg-emerald-950/20">
            <CardContent className="p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                  Cuotas de Hoy
                </span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-lg font-bold text-emerald-900 dark:text-emerald-200 mt-1">
                {radar.cuotasHoyList.length} cuotas
              </p>
              <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                {radar.cuotasHoyList.filter((c) => c.estado === "pagada").length} cobradas
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Accesos Rápidos */}
        <div className="flex gap-2">
          <Link href="/ventas/nueva" className="flex-1">
            <Button variant="outline" className="w-full text-xs font-semibold h-10 border-dashed justify-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-primary" />
              Vender a Crédito
            </Button>
          </Link>
          <Button 
            variant="outline" 
            onClick={() => setIsClienteModalOpen(true)}
            className="flex-1 text-xs font-semibold h-10 border-dashed justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5 text-primary" />
            Nueva Clienta
          </Button>
        </div>

        {/* Lista del Radar: Cobranzas de hoy */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-primary" />
              Cobranzas del Día
            </h3>
            <span className="text-xs text-muted-foreground font-medium">
              {radar.cuotasHoyList.length} para hoy
            </span>
          </div>

          {radar.cuotasHoyList.length === 0 ? (
            <Card className="p-6 text-center border-dashed border-slate-300 dark:border-slate-800">
              <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto mb-2">
                <PartyPopper className="w-6 h-6" />
              </div>
              <h4 className="font-bold text-sm text-foreground">
                ¡Todo al día por hoy!
              </h4>
              <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                No tienes más cuotas programadas que venzan en el día de hoy.
              </p>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {radar.cuotasHoyList.map((cuota) => (
                <Card
                  key={cuota.id}
                  className={`overflow-hidden transition-all duration-150 border ${
                    cuota.estado === "pagada"
                      ? "bg-emerald-50/30 border-emerald-200 dark:border-emerald-900"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <div className="p-3.5">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-foreground">
                            {cuota.clienteNombre}
                          </span>
                          {cuota.estado === "pagada" ? (
                            <Badge variant="success">Pagada</Badge>
                          ) : (
                            <Badge variant="warning">Hoy</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {cuota.productoNombre}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Cuota {cuota.numero_cuota}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="font-extrabold text-base text-foreground">
                          {formatCurrency(cuota.monto)}
                        </p>
                      </div>
                    </div>

                    {/* Acciones directas por tarjeta */}
                    <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-border/60">
                      <div className="flex items-center gap-1">
                        {cuota.clienteTelefono && (
                          <>
                            <a
                              href={`https://wa.me/${cuota.clienteTelefono.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(
                                `¡Hola ${cuota.clienteNombre}! Paso a recordarte la cuota ${cuota.numero_cuota} de ${formatCurrency(cuota.monto)} que vence hoy. ¡Muchas gracias!`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 active:scale-95 transition-all"
                              title="Enviar WhatsApp"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                            <a
                              href={`tel:${cuota.clienteTelefono}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 active:scale-95 transition-all"
                              title="Llamar"
                            >
                              <Phone className="w-4 h-4" />
                            </a>
                          </>
                        )}
                      </div>

                      {cuota.estado === "pagada" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs font-semibold text-emerald-600 gap-1 cursor-default hover:bg-transparent"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          Cobrado
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="default"
                          className="h-8 px-3 text-xs font-semibold gap-1 shadow-sm active:scale-95 bg-emerald-600 hover:bg-emerald-700"
                          onClick={() => setSelectedCuota(cuota)}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Registrar Pago
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal de Pago con Recibo WhatsApp */}
      <RegistrarPagoModal
        cuota={selectedCuota}
        onClose={() => setSelectedCuota(null)}
      />

      {/* Modal para Crear Clienta */}
      <NuevoClienteModal
        isOpen={isClienteModalOpen}
        onClose={() => setIsClienteModalOpen(false)}
      />
    </MobileContainer>
  );
}
