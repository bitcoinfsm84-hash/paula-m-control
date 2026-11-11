"use client";

import React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/db/dexie";
import { 
  ShoppingBag, 
  Plus, 
  ChevronRight,
  PackageOpen
} from "lucide-react";
import { MobileContainer } from "@/components/layout/MobileContainer";
import { AppHeader } from "@/components/layout/AppHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function VentasPage() {
  const ventasConProgreso = useLiveQuery(async () => {
    const ventas = await db.ventas.reverse().sortBy("created_at");
    const clientes = await db.clientes.toArray();
    const clienteMap = new Map(clientes.map((c) => [c.id, c]));

    const result = [];
    for (const v of ventas) {
      const cuotas = await db.cuotas.where("venta_id").equals(v.id).toArray();
      const cuotasPagadas = cuotas.filter((c) => c.estado === "pagada").length;
      const cliente = clienteMap.get(v.cliente_id);

      result.push({
        ...v,
        clienteNombre: cliente?.nombre || "Clienta no especificada",
        cuotasTotales: cuotas.length,
        cuotasPagadas,
      });
    }

    return result;
  }, []);

  return (
    <MobileContainer>
      <AppHeader
        title="Ventas a Crédito"
        subtitle={`${ventasConProgreso?.length || 0} créditos registrados`}
        action={
          <Link href="/ventas/nueva">
            <Button size="sm" className="h-9 gap-1 font-semibold">
              <Plus className="w-4 h-4" />
              Nueva
            </Button>
          </Link>
        }
      />

      <div className="p-4 space-y-3">
        {!ventasConProgreso || ventasConProgreso.length === 0 ? (
          <Card className="p-8 text-center border-dashed">
            <ShoppingBag className="w-10 h-10 text-muted-foreground mx-auto mb-2 opacity-40" />
            <h4 className="font-bold text-sm text-foreground">
              Aún no tienes ventas a crédito
            </h4>
            <p className="text-xs text-muted-foreground mt-1 mb-4">
              Registra una venta, selecciona la clienta, el producto y el plan de cuotas.
            </p>
            <Link href="/ventas/nueva">
              <Button size="sm" className="gap-1.5">
                <Plus className="w-4 h-4" />
                Crear Primera Venta
              </Button>
            </Link>
          </Card>
        ) : (
          ventasConProgreso.map((venta) => {
            const progresoPct = venta.cuotasTotales > 0
              ? Math.round((venta.cuotasPagadas / venta.cuotasTotales) * 100)
              : 0;
            const isCompletada = venta.estado === "completada" || (venta.cuotasTotales > 0 && venta.cuotasPagadas === venta.cuotasTotales);

            return (
              <Card
                key={venta.id}
                className="border-border hover:border-primary/50 transition-all duration-150"
              >
                <div className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between">
                    <div>
                      <Link 
                        href={`/clientes/${venta.cliente_id}`}
                        className="font-bold text-sm text-foreground hover:text-primary transition-colors"
                      >
                        {venta.clienteNombre}
                      </Link>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {venta.notas || "Venta a crédito"}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Inició el {formatDate(venta.fecha)} • Plan {venta.frecuencia_cuotas}
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="text-base font-extrabold text-foreground">
                        {formatCurrency(venta.total)}
                      </span>
                      <div className="mt-1">
                        {isCompletada ? (
                          <Badge variant="success" className="text-[10px] py-0 px-1.5 h-4">
                            Completada
                          </Badge>
                        ) : (
                          <Badge variant="warning" className="text-[10px] py-0 px-1.5 h-4">
                            En Cobro
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Barra de progreso de cuotas */}
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] font-medium">
                      <span className="text-muted-foreground">Progreso de pagos</span>
                      <span className="text-foreground font-semibold">
                        {venta.cuotasPagadas} de {venta.cuotasTotales} cuotas ({progresoPct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isCompletada ? "bg-emerald-500" : "bg-primary"
                        }`}
                        style={{ width: `${progresoPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>
    </MobileContainer>
  );
}
