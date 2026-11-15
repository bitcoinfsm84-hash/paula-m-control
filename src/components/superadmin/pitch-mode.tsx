"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";

import { formatearUsd } from "@/lib/suscripcion";
import { DEMO_METRICAS, useSuperadminDemo } from "@/components/superadmin/demo";
import { calcularUnitEconomics } from "@/lib/saasMetricas";
import {
  obtenerMetricasSaas,
  type MetricasSaas,
} from "@/lib/metricasNube";

export interface PitchModeProps {
  open: boolean;
  onClose: () => void;
}

export function PitchMode({ open, onClose }: PitchModeProps) {
  const [metricasReales, setMetricas] = useState<MetricasSaas | null>(null);
  const { demo } = useSuperadminDemo();
  const metricas = demo ? DEMO_METRICAS : metricasReales;
  const [cargando, setCargando] = useState(false);
  const [cac, setCac] = useState(0);

  useEffect(() => {
    if (!open) return;
    setCargando(true);
    try {
      const guardado = Number(window.localStorage.getItem("pm.sa.cac") ?? 0);
      if (Number.isFinite(guardado) && guardado >= 0) setCac(guardado);
    } catch {
      /* almacenamiento bloqueado */
    }

    void obtenerMetricasSaas().then((resultado) => {
      setMetricas(resultado.ok ? (resultado.metricas ?? null) : null);
      setCargando(false);
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const alTeclear = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") onClose();
    };
    window.addEventListener("keydown", alTeclear);
    return () => {
      document.body.style.overflow = anterior;
      window.removeEventListener("keydown", alTeclear);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    if (typeof document !== "undefined" && !document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
    return () => {
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
    };
  }, [open]);

  const cargandoVista = demo ? false : cargando;

  const unit = useMemo(
    () =>
      calcularUnitEconomics({
        mrrUsd: metricas?.mrrUsd ?? 0,
        activos: metricas?.negociosActivos ?? 0,
        vencidos: metricas?.negociosVencidos ?? 0,
        total: metricas?.negociosTotal ?? 0,
        cacUsd: cac,
      }),
    [metricas, cac],
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pitch Mode"
      className="fixed inset-0 z-[100] overflow-y-auto bg-zinc-950 px-5 py-6 text-zinc-50 sm:px-10 sm:py-8"
    >
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-[1400px] flex-col">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-emerald-300">
              <span className="font-display text-lg font-semibold">P</span>
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Paula M Control
              </p>
              <p className="text-sm text-zinc-300">Investor snapshot</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 text-sm text-zinc-200 transition hover:bg-white/[0.12]"
          >
            <X aria-hidden="true" className="h-4 w-4" />
            Salir del Pitch Mode
          </button>
        </header>

        <main className="flex flex-1 flex-col justify-center py-14 sm:py-20">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-emerald-300">
            SaaS para boutiques · Argentina
          </p>
          <h1 className="mt-5 max-w-4xl font-display text-[clamp(3rem,8vw,7rem)] font-semibold leading-[0.88] tracking-[-0.05em]">
            La libreta digital
            <br />
            de las boutiques.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-zinc-400">
            Catálogo, crédito propio, cobranza y equipo en una sola plataforma.
            Números vivos de la operación.
          </p>

          <div className="mt-14 grid gap-x-8 gap-y-10 border-t border-white/15 pt-10 sm:grid-cols-2 lg:grid-cols-5">
            <PitchNumber
              label="MRR"
              value={formatearUsd(unit.mrrUsd)}
              hint="Ingreso recurrente mensual"
              loading={cargandoVista}
              featured
            />
            <PitchNumber
              label="ARR"
              value={formatearUsd(unit.arrUsd)}
              hint="Proyección anual"
              loading={cargandoVista}
            />
            <PitchNumber
              label="Churn"
              value={`${unit.churnPct.toFixed(1)}%`}
              hint="Negocios vencidos / total"
              loading={cargandoVista}
            />
            <PitchNumber
              label="LTV"
              value={formatearUsd(unit.ltvUsd)}
              hint={`Ticket ${formatearUsd(unit.ticketPromedioUsd)} · ${unit.mesesRetencion.toFixed(0)} meses`}
              loading={cargandoVista}
            />
            <PitchNumber
              label="Clientes activos"
              value={String(metricas?.negociosActivos ?? 0)}
              hint={`${metricas?.negociosTotal ?? 0} cuentas totales`}
              loading={cargandoVista}
            />
          </div>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-5 text-xs text-zinc-500">
          <span>
            {cargandoVista ? "Actualizando métricas…" : demo ? "Datos de demostración · no tocan la base" : "Datos de la plataforma en vivo"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            LTV/CAC{" "}
            <strong className="text-zinc-200">
              {unit.ltvCac === null ? "—" : `${unit.ltvCac.toFixed(1)}×`}
            </strong>
            <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 text-emerald-300" />
          </span>
        </footer>
      </div>
    </div>
  );
}

function PitchNumber({
  label,
  value,
  hint,
  loading,
  featured = false,
}: {
  label: string;
  value: string;
  hint: string;
  loading: boolean;
  featured?: boolean;
}) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
        {label}
      </p>
      <p
        className={
          featured
            ? "mt-3 font-display text-[clamp(2.4rem,4.5vw,4.5rem)] font-semibold leading-none tracking-[-0.04em] text-emerald-300"
            : "mt-3 font-display text-[clamp(2rem,3.6vw,3.6rem)] font-semibold leading-none tracking-[-0.04em] text-zinc-50"
        }
      >
        {loading ? "—" : value}
      </p>
      <p className="mt-2 text-xs leading-snug text-zinc-500">{hint}</p>
    </div>
  );
}
