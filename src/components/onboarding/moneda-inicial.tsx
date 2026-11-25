"use client";

import { useEffect, useState } from "react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { confirmarMonedaNegocio } from "@/lib/negocioNube";
import {
  MONEDAS,
  etiquetaMonedaConCodigo,
  formatearMoneda,
  type Moneda,
} from "@/lib/monedas";
import {
  etiquetaPasoMoneda,
  monedaInicialPrimerosPasos,
  requiereConfirmarMoneda,
} from "@/lib/primerosPasos";

/**
 * Gate obligatorio de los primeros pasos (Fase 87).
 *
 * Se monta en `ProtectedShell`: si la dueña todavía no confirmó la moneda, tapa
 * la app hasta que la elija (incluido el catálogo). No edita las pantallas
 * protegidas: es un overlay global.
 */
export function MonedaInicialGate() {
  const { rol, negocio, refrescar } = useAcceso();
  const { toast } = useToast();
  const [moneda, setMoneda] = useState<Moneda>(
    monedaInicialPrimerosPasos(negocio.moneda),
  );
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [conVentas, setConVentas] = useState(false);

  const pendiente = requiereConfirmarMoneda({
    rol,
    monedaConfirmadaEn: negocio.monedaConfirmadaEn,
  });

  useEffect(() => {
    if (!pendiente) return;
    setMoneda(monedaInicialPrimerosPasos(negocio.moneda));
  }, [pendiente, negocio.moneda]);

  if (!pendiente) return null;

  const confirmar = async (elegida: Moneda) => {
    setGuardando(true);
    setError("");
    try {
      const resultado = await confirmarMonedaNegocio(elegida);
      if (!resultado.ok) {
        setConVentas(resultado.motivo === "con_ventas");
        setError(resultado.error ?? "No pudimos guardar la moneda.");
        return;
      }
      setConVentas(false);
      await refrescar();
      toast({
        title: "Moneda confirmada",
        description: `Tu negocio va a mostrar los importes en ${etiquetaMonedaConCodigo(elegida)}.`,
        tone: "success",
      });
    } finally {
      setGuardando(false);
    }
  };

  const actual = monedaInicialPrimerosPasos(negocio.moneda);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/70 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="moneda-inicial-titulo"
        className="glass-panel w-full max-w-md rounded-lg border border-line p-5 shadow-sheet"
      >
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-accent">
          {etiquetaPasoMoneda()}
        </p>
        <h2
          id="moneda-inicial-titulo"
          className="mt-1 font-display text-title text-ink"
        >
          Elegí la moneda de tu negocio
        </h2>
        <p className="mt-2 text-sm text-ink-2">
          La moneda define cómo se muestran los precios, las ventas, la caja y
          los reportes. No convierte los importes que ya hayas cargado.
        </p>

        <label
          htmlFor="moneda-inicial"
          className="mt-4 block text-xs font-semibold uppercase tracking-[0.12em] text-ink-3"
        >
          Moneda
        </label>
        <select
          id="moneda-inicial"
          value={moneda}
          onChange={(evento) => setMoneda(evento.target.value as Moneda)}
          className="focus-ring mt-1 h-11 w-full appearance-none rounded-md border border-line bg-surface px-3 text-body text-ink"
        >
          {MONEDAS.map((codigo) => (
            <option key={codigo} value={codigo}>
              {etiquetaMonedaConCodigo(codigo)}
            </option>
          ))}
        </select>

        <p className="mt-3 rounded-md border border-line bg-surface-2/50 px-3 py-2 text-sm text-ink-2">
          Se va a ver así:{" "}
          <strong className="tabular text-ink">
            {formatearMoneda(15000, moneda)}
          </strong>
        </p>

        <p className="mt-3 text-xs text-ink-3">
          Si ya cargaste ventas, la moneda queda fija para no mezclar importes.
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-3 rounded-md border border-danger/30 bg-danger-soft/40 px-3 py-2 text-sm text-danger"
          >
            <p>{error}</p>
            {conVentas ? (
              <button
                type="button"
                onClick={() => void confirmar(actual)}
                disabled={guardando}
                className="focus-ring mt-2 min-h-[36px] rounded-md border border-danger/40 px-2 text-xs font-semibold text-danger disabled:opacity-60"
              >
                Confirmar {etiquetaMonedaConCodigo(actual)} sin cambiar
              </button>
            ) : null}
          </div>
        ) : null}

        <Button
          onClick={() => void confirmar(moneda)}
          loading={guardando}
          disabled={guardando}
          className="mt-4 w-full"
        >
          Confirmar moneda
        </Button>
      </div>
    </div>
  );
}
