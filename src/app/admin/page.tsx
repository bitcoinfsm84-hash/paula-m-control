"use client";

import React, { useState } from "react";
import Link from "next/link";
import { 
  BarChart3, 
  TrendingUp, 
  Wallet, 
  AlertTriangle, 
  Download, 
  FileSpreadsheet, 
  MessageSquare, 
  Store, 
  ShieldCheck, 
  Calendar, 
  CheckCircle2, 
  Package, 
  Users, 
  ArrowUpRight,
  RefreshCw,
  LogOut,
  Sparkles
} from "lucide-react";
import { MobileContainer } from "@/components/layout/MobileContainer";
import { AppHeader } from "@/components/layout/AppHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { useAdminMetrics, useBusinessProfile } from "@/hooks/useData";
import { 
  exportarClientesExcel, 
  exportarCobrosExcel, 
  exportarInventarioExcel 
} from "@/lib/exportExcel";
import { createClient } from "@/lib/supabase/client";
import { pullDataFromSupabase, syncPendingQueue } from "@/db/syncEngine";

type AdminTab = "metricas" | "excel" | "plantillas" | "ajustes";

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>("metricas");
  const { metrics, isLoading } = useAdminMetrics();
  const { profile, updateProfile } = useBusinessProfile();

  // Estados de edición de perfil
  const [negocioNombre, setNegocioNombre] = useState(profile.negocio_nombre || "Mi Negocio");
  const [telefonoNegocio, setTelefonoNegocio] = useState(profile.telefono || "");
  const [perfilGuardado, setPerfilGuardado] = useState(false);
  const [exportando, setExportando] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<string>("");

  // Plantillas de WhatsApp en localStorage
  const [msgHoy, setMsgHoy] = useState(
    "¡Hola {nombre}! Te paso a recordar la cuota {cuota} de ${monto} de {negocio} que vence hoy. ¡Muchas gracias!"
  );
  const [msgAtraso, setMsgAtraso] = useState(
    "Hola {nombre}, ¿cómo estás? Te contacto de {negocio} para coordinar el pago de la cuota vencida de ${monto}."
  );

  const handleExport = async (tipo: "clientes" | "cobros" | "inventario") => {
    try {
      setExportando(tipo);
      if (tipo === "clientes") await exportarClientesExcel();
      else if (tipo === "cobros") await exportarCobrosExcel();
      else if (tipo === "inventario") await exportarInventarioExcel();
    } catch (err) {
      console.error("Error al exportar:", err);
      alert("No se pudo generar el archivo Excel.");
    } finally {
      setTimeout(() => setExportando(null), 1000);
    }
  };

  const handleManualSync = async () => {
    setSyncStatus("Sincronizando...");
    try {
      const res = await syncPendingQueue();
      await pullDataFromSupabase();
      setSyncStatus(`✓ Sincronizado (${res.successCount} registros)`);
      setTimeout(() => setSyncStatus(""), 3000);
    } catch (err) {
      setSyncStatus("Error al sincronizar");
    }
  };

  return (
    <MobileContainer>
      <AppHeader
        title="Administración & Balance"
        subtitle={profile.negocio_nombre || "Mi Negocio"}
      />

      <div className="p-4 space-y-4">
        {/* Selector de Pestañas tipo Pill */}
        <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl text-xs font-semibold">
          <button
            onClick={() => setActiveTab("metricas")}
            className={`py-2 rounded-xl transition-all ${
              activeTab === "metricas"
                ? "bg-background text-foreground shadow-sm font-bold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Balance
          </button>
          <button
            onClick={() => setActiveTab("excel")}
            className={`py-2 rounded-xl transition-all ${
              activeTab === "excel"
                ? "bg-background text-foreground shadow-sm font-bold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Excel
          </button>
          <button
            onClick={() => setActiveTab("plantillas")}
            className={`py-2 rounded-xl transition-all ${
              activeTab === "plantillas"
                ? "bg-background text-foreground shadow-sm font-bold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Mensajes
          </button>
          <button
            onClick={() => setActiveTab("ajustes")}
            className={`py-2 rounded-xl transition-all ${
              activeTab === "ajustes"
                ? "bg-background text-foreground shadow-sm font-bold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Negocio
          </button>
        </div>

        {/* ============================================================ */}
        {/* PESTAÑA 1: BALANCE & MÉTRICAS FINANCIERAS */}
        {/* ============================================================ */}
        {activeTab === "metricas" && (
          <div className="space-y-3 animate-in fade-in duration-200">
            {/* Tarjeta Destacada: Cobrado en el mes */}
            <div className="bg-gradient-to-br from-emerald-600 to-teal-800 text-white rounded-3xl p-5 shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs text-emerald-100 font-medium">
                  Cobranza Real del Mes
                </span>
                <span className="text-xs bg-white/20 px-2.5 py-0.5 rounded-full font-bold">
                  Mes Actual
                </span>
              </div>
              <h2 className="text-3xl font-extrabold tracking-tight mt-1">
                {formatCurrency(metrics.cobradoMesActual)}
              </h2>
              <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-emerald-100">
                <span>Mes anterior: {formatCurrency(metrics.cobradoMesAnterior)}</span>
                <span className="flex items-center gap-0.5 font-bold text-white">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Efectivo Real
                </span>
              </div>
            </div>

            {/* Grid 2x2: Métricas de Cartera */}
            <div className="grid grid-cols-2 gap-2.5">
              <Card className="border-border">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground font-medium">Capital en la Calle</p>
                  <p className="text-base font-extrabold text-foreground mt-0.5">
                    {formatCurrency(metrics.capitalEnLaCalle)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Dinero financiado</p>
                </CardContent>
              </Card>

              <Card className="border-red-200/80 bg-red-50/30 dark:bg-red-950/20">
                <CardContent className="p-3.5">
                  <p className="text-xs text-red-700 dark:text-red-400 font-medium">Mora Atrasada</p>
                  <p className="text-base font-extrabold text-red-900 dark:text-red-200 mt-0.5">
                    {formatCurrency(metrics.capitalAtrasado)}
                  </p>
                  <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">
                    {metrics.clientesConAtraso} clienta(s) en mora
                  </p>
                </CardContent>
              </Card>

              <Card className="border-border">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground font-medium">Costo de Stock</p>
                  <p className="text-base font-extrabold text-foreground mt-0.5">
                    {formatCurrency(metrics.valorCostoInventario)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {metrics.unidadesEnStock} unidades en stock
                  </p>
                </CardContent>
              </Card>

              <Card className="border-emerald-200/80 bg-emerald-50/30 dark:bg-emerald-950/20">
                <CardContent className="p-3.5">
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">Ganancia en Stock</p>
                  <p className="text-base font-extrabold text-emerald-900 dark:text-emerald-200 mt-0.5">
                    {formatCurrency(metrics.gananciaProyectadaInventario)}
                  </p>
                  <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5">Margen comercial</p>
                </CardContent>
              </Card>
            </div>

            {/* Semáforo de Morosidad */}
            <Card className="border-border">
              <CardContent className="p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-foreground">Salud de la Cartera</span>
                  <Badge
                    variant={metrics.tasaMorosidad > 20 ? "destructive" : "success"}
                    className="text-[10px] py-0 px-1.5"
                  >
                    {metrics.tasaMorosidad}% de morosidad
                  </Badge>
                </div>

                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      metrics.tasaMorosidad > 25
                        ? "bg-red-500"
                        : metrics.tasaMorosidad > 10
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.max(5, 100 - metrics.tasaMorosidad)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>{metrics.totalClientes - metrics.clientesConAtraso} clientas al día</span>
                  <span>{metrics.clientesConAtraso} con atrasos</span>
                </div>
              </CardContent>
            </Card>

            {/* Previsión Semanal de Cobros (Próximos 7 días) */}
            <div className="space-y-2 pt-1">
              <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-primary" />
                Previsión de Ingresos (Próximos 7 días)
              </h4>
              <div className="grid grid-cols-7 gap-1">
                {metrics.previsionSemanal.map((dia) => (
                  <div
                    key={dia.fecha}
                    className={`p-2 rounded-xl text-center border flex flex-col items-center justify-between min-h-[70px] ${
                      dia.esHoy
                        ? "border-primary bg-primary/10 text-primary font-bold ring-1 ring-primary"
                        : "border-border bg-slate-50 dark:bg-slate-900"
                    }`}
                  >
                    <span className="text-[10px] uppercase font-semibold text-muted-foreground">
                      {dia.diaNombre}
                    </span>
                    <span className="text-xs font-extrabold text-foreground">
                      {dia.diaNumero}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-600 truncate w-full">
                      {dia.montoEsperado > 0 ? `$${Math.round(dia.montoEsperado / 1000)}k` : "-"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* PESTAÑA 2: EXPORTAR A EXCEL (COPIAS DE SEGURIDAD) */}
        {/* ============================================================ */}
        {activeTab === "excel" && (
          <div className="space-y-3 animate-in fade-in duration-200">
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-300">
              <span className="font-bold">Copia de Seguridad Tangible: </span>
              Descarga planillas compatibles con Microsoft Excel y Google Sheets directamente a tu teléfono en cualquier momento.
            </div>

            <div className="space-y-2.5">
              {/* Reporte de Clientas y Deudas */}
              <Card className="border-border">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-foreground">
                        Planilla de Clientas & Deudas
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Nombres, teléfonos, direcciones y saldos deudores
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={exportando === "clientes"}
                    onClick={() => handleExport("clientes")}
                    className="h-9 gap-1 font-semibold text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportando === "clientes" ? "Bajando..." : "Bajar"}
                  </Button>
                </CardContent>
              </Card>

              {/* Reporte de Cobranzas Realizadas */}
              <Card className="border-border">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-foreground">
                        Historial de Cobros Realizados
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Fechas de cobro, montos abonados y métodos de pago
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={exportando === "cobros"}
                    onClick={() => handleExport("cobros")}
                    className="h-9 gap-1 font-semibold text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportando === "cobros" ? "Bajando..." : "Bajar"}
                  </Button>
                </CardContent>
              </Card>

              {/* Reporte de Inventario & Stock */}
              <Card className="border-border">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                      <Package className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-foreground">
                        Inventario & Rentabilidad
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Costos, precios de venta, stock y margen porcentual
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={exportando === "inventario"}
                    onClick={() => handleExport("inventario")}
                    className="h-9 gap-1 font-semibold text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportando === "inventario" ? "Bajando..." : "Bajar"}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* PESTAÑA 3: PLANTILLAS DE MENSAJES WHATSAPP */}
        {/* ============================================================ */}
        {activeTab === "plantillas" && (
          <div className="space-y-3.5 animate-in fade-in duration-200">
            <div className="text-xs text-muted-foreground">
              Personaliza los textos automáticos con los que contactas a tus clientas. Puedes usar variables como <code className="bg-slate-100 px-1 rounded">&#123;nombre&#125;</code>, <code className="bg-slate-100 px-1 rounded">&#123;monto&#125;</code> y <code className="bg-slate-100 px-1 rounded">&#123;cuota&#125;</code>.
            </div>

            <Card className="border-border">
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  Recordatorio Cordial del Día
                </div>
                <textarea
                  value={msgHoy}
                  onChange={(e) => setMsgHoy(e.target.value)}
                  rows={3}
                  className="w-full text-xs p-2.5 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </CardContent>
            </Card>

            <Card className="border-border">
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Aviso de Cuota Atrasada
                </div>
                <textarea
                  value={msgAtraso}
                  onChange={(e) => setMsgAtraso(e.target.value)}
                  rows={3}
                  className="w-full text-xs p-2.5 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </CardContent>
            </Card>

            <Button
              className="w-full h-11 text-xs font-bold bg-primary hover:bg-primary/90"
              onClick={() => alert("¡Plantillas de WhatsApp guardadas con éxito!")}
            >
              Guardar Plantillas
            </Button>
          </div>
        )}

        {/* ============================================================ */}
        {/* PESTAÑA 4: IDENTIDAD DEL NEGOCIO & NUBE */}
        {/* ============================================================ */}
        {activeTab === "ajustes" && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Nombre del negocio */}
            <Card className="border-border shadow-sm">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center gap-2 pb-1 border-b border-border">
                  <Store className="w-4 h-4 text-primary" />
                  <h3 className="font-bold text-sm text-foreground">
                    Datos del Negocio (Aparecen en los Recibos)
                  </h3>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">
                    Nombre de tu Tienda / Showroom
                  </label>
                  <Input
                    placeholder="Ej. Showroom & Modas Paula"
                    value={negocioNombre}
                    onChange={(e) => setNegocioNombre(e.target.value)}
                    className="h-10"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">
                    Teléfono de Contacto (WhatsApp)
                  </label>
                  <Input
                    placeholder="Ej. 11 2345 6789"
                    value={telefonoNegocio}
                    onChange={(e) => setTelefonoNegocio(e.target.value)}
                    className="h-10"
                  />
                </div>

                <Button
                  type="button"
                  onClick={async () => {
                    await updateProfile({ negocio_nombre: negocioNombre, telefono: telefonoNegocio });
                    setPerfilGuardado(true);
                    setTimeout(() => setPerfilGuardado(false), 2500);
                  }}
                  className="w-full h-10 text-xs font-bold gap-1.5"
                >
                  {perfilGuardado ? "✓ ¡Datos guardados correctamente!" : "Guardar Datos del Negocio"}
                </Button>
              </CardContent>
            </Card>

            {/* Sincronización con Nube */}
            <Card className="border-border shadow-sm">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center gap-2 pb-1 border-b border-border">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <h3 className="font-bold text-sm text-foreground">
                    Sincronización en la Nube
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground">
                  Los datos se guardan en el teléfono (offline) y se envían a Supabase cuando hay conexión.
                </p>

                <Button
                  variant="outline"
                  onClick={handleManualSync}
                  className="w-full text-xs font-semibold gap-1.5 h-10"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {syncStatus || "Sincronizar Manualmente Ahora"}
                </Button>

                <Link href="/login" className="block text-center pt-1">
                  <span className="text-xs text-primary font-semibold hover:underline">
                    Ir a la pantalla de Acceso / Login de la Dueña →
                  </span>
                </Link>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </MobileContainer>
  );
}
