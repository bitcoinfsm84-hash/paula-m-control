"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section";
import { useToast } from "@/components/ui/toast";
import { formatDateShort } from "@/lib/format";
import { formatearArs, type PlanSuscripcion } from "@/lib/suscripcion";
import {
  listarNegociosAdmin,
  listarPlanes,
  type NegocioAdmin,
  type ResultadoCargarSaldo,
} from "@/lib/suscripcionNube";
import { CargarSaldoSheet } from "./suscripciones/cargar-saldo-sheet";
import { NegociosCard } from "./suscripciones/negocios-card";
import { PeriodosCard } from "./suscripciones/periodos-card";
import { PlanesCard } from "./suscripciones/planes-card";
import { ReciboSheet, type ReciboPago } from "./suscripciones/recibo-sheet";
import { pareceFaltaSql } from "./suscripciones/panelHelpers";
import { MetricasSaas } from "./metricas-saas";
import { CotizacionesCard } from "./cotizaciones-card";

/**
 * Panel de Suscripciones y billetera (Fase 4) para el superadmin.
 *
 * Tres bloques:
 * 1. Planes (CRUD con precio en ARS y límites).
 * 2. Negocios (dueño, plan, estado, saldo, uso + buscador).
 * 3. Carga de saldo prepago con recibo para mandar por WhatsApp.
 *
 * No muestra datos de la libreta de cada negocio (clientes, ventas, PIN): solo
 * información administrativa de la plataforma.
 */
export function SuscripcionesPanel() {
  const { toast } = useToast();

  const [planes, setPlanes] = useState<PlanSuscripcion[]>([]);
  const [negocios, setNegocios] = useState<NegocioAdmin[]>([]);
  const [cargandoPlanes, setCargandoPlanes] = useState(true);
  const [cargandoNegocios, setCargandoNegocios] = useState(true);
  const [errorPlanes, setErrorPlanes] = useState<string | null>(null);
  const [errorNegocios, setErrorNegocios] = useState<string | null>(null);
  const [sinSqlPlanes, setSinSqlPlanes] = useState(false);
  const [sinSqlNegocios, setSinSqlNegocios] = useState(false);

  const [saldoPara, setSaldoPara] = useState<NegocioAdmin | null>(null);
  const [recibo, setRecibo] = useState<ReciboPago | null>(null);

  const cargarPlanes = useCallback(async () => {
    setCargandoPlanes(true);
    setErrorPlanes(null);

    try {
      const resultado = await listarPlanes();

      if (!resultado.ok) {
        setPlanes([]);
        if (pareceFaltaSql(resultado.error)) {
          setSinSqlPlanes(true);
        } else {
          setSinSqlPlanes(false);
          if (resultado.error) {
            console.warn("[suscripciones] no se pudieron leer los planes:", resultado.error);
          }
          setErrorPlanes(
            "No pudimos leer los planes. Revisá la conexión y probá de nuevo.",
          );
        }
        return;
      }

      setSinSqlPlanes(false);
      setPlanes(resultado.planes);
    } catch (fallo) {
      console.warn("[suscripciones] error inesperado leyendo planes:", fallo);
      setErrorPlanes(
        "No pudimos leer los planes. Revisá la conexión y probá de nuevo.",
      );
    } finally {
      setCargandoPlanes(false);
    }
  }, []);

  const cargarNegocios = useCallback(async () => {
    setCargandoNegocios(true);
    setErrorNegocios(null);

    try {
      const resultado = await listarNegociosAdmin();

      if (!resultado.ok) {
        setNegocios([]);
        if (resultado.motivo === "sin_sql") {
          setSinSqlNegocios(true);
        } else {
          setSinSqlNegocios(false);
          if (resultado.error) {
            console.warn(
              "[suscripciones] no se pudieron leer los negocios:",
              resultado.error,
            );
          }
          setErrorNegocios(
            resultado.motivo === "no_superadmin"
              ? "Solo una cuenta superadmin puede ver los negocios."
              : "No pudimos leer los negocios. Revisá la conexión y probá de nuevo.",
          );
        }
        return;
      }

      setSinSqlNegocios(false);
      setNegocios(resultado.negocios);
    } catch (fallo) {
      console.warn(
        "[suscripciones] error inesperado leyendo negocios:",
        fallo,
      );
      setErrorNegocios(
        "No pudimos leer los negocios. Revisá la conexión y probá de nuevo.",
      );
    } finally {
      setCargandoNegocios(false);
    }
  }, []);

  useEffect(() => {
    void cargarPlanes();
  }, [cargarPlanes]);

  useEffect(() => {
    void cargarNegocios();
  }, [cargarNegocios]);

  const recargarTodo = useCallback(async () => {
    await Promise.all([cargarPlanes(), cargarNegocios()]);
  }, [cargarPlanes, cargarNegocios]);

  const alCargarSaldo = async (
    resultado: ResultadoCargarSaldo,
    monto: number,
  ) => {
    const negocio = saldoPara;
    if (!negocio) return;

    const saldo =
      resultado.saldoDisponible ?? negocio.suscripcion.saldoDisponible;
    const vencimiento = resultado.fechaVencimiento ?? null;

    setSaldoPara(null);
    setRecibo({
      negocio,
      monto,
      saldoDisponible: saldo,
      fechaVencimiento: vencimiento,
      plan: resultado.plan ?? negocio.plan,
      fecha: new Date(),
    });

    toast({
      title: "Saldo cargado",
      description: `${formatearArs(monto)} acreditados · nuevo saldo ${formatearArs(
        saldo,
      )}${vencimiento ? ` · vence ${formatDateShort(vencimiento)}` : ""}.`,
      tone: "success",
    });

    await cargarNegocios();
  };

  return (
    <section className="space-y-4">
      <SectionHeading
        title="Suscripciones y billetera"
        hint="Planes con cobro en ARS y referencia en USD, estado de cada negocio y cargas de saldo prepago. El recibo se comparte por WhatsApp con el dueño."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void recargarTodo()}
            loading={cargandoPlanes || cargandoNegocios}
            iconLeft={<RefreshCw className="h-4 w-4" />}
          >
            Actualizar
          </Button>
        }
      />

      <CotizacionesCard />

      <MetricasSaas />

      <PlanesCard
        planes={planes}
        cargando={cargandoPlanes}
        error={errorPlanes}
        sinSql={sinSqlPlanes}
        onRecargar={cargarPlanes}
      />

      <PeriodosCard />

      <NegociosCard
        negocios={negocios}
        cargando={cargandoNegocios}
        error={errorNegocios}
        sinSql={sinSqlNegocios}
        onRecargar={cargarNegocios}
        onCargarSaldo={setSaldoPara}
      />

      <CargarSaldoSheet
        negocio={saldoPara}
        onClose={() => setSaldoPara(null)}
        onSuccess={alCargarSaldo}
      />

      <ReciboSheet recibo={recibo} onClose={() => setRecibo(null)} />
    </section>
  );
}
