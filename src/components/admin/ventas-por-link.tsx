"use client";

import { useEffect, useMemo, useState } from "react";
import { Link2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useVentasPorLink } from "@/hooks/useData";
import { listarEquipo } from "@/lib/negocioNube";
import { formatMoney } from "@/lib/format";
import {
  agruparVentasPorLink,
  resumenVentasPorLink,
  type MiembroLink,
} from "@/lib/ventasPorLink";

/**
 * Reporte interno "Ventas por link" (Fase 55).
 *
 * Mide el rendimiento de los links compartidos (empleadas incluidas) usando
 * `ventas.origen_ref`. **No liquida comisiones**: eso es exclusivo de las
 * revendedoras (Fase 36).
 */

function fechaCorta(fecha: string): string {
  const [anio, mes, dia] = String(fecha ?? "").slice(0, 10).split("-");
  if (!anio || !mes || !dia) return "—";
  return `${dia}/${mes}/${anio.slice(2)}`;
}

export function VentasPorLink() {
  const { ventas, isLoading, error } = useVentasPorLink();
  const [miembros, setMiembros] = useState<MiembroLink[]>([]);
  const [cargandoEquipo, setCargandoEquipo] = useState(true);

  useEffect(() => {
    let activo = true;
    void listarEquipo()
      .then((resultado) => {
        if (!activo || !resultado.ok) return;
        setMiembros(
          resultado.miembros.map((miembro) => ({
            usuarioId: miembro.usuarioId,
            nombre: miembro.nombre,
            rol: miembro.rol,
          })),
        );
      })
      .catch(() => undefined)
      .finally(() => {
        if (activo) setCargandoEquipo(false);
      });
    return () => {
      activo = false;
    };
  }, []);

  const filas = useMemo(
    () => agruparVentasPorLink(ventas, miembros),
    [ventas, miembros],
  );
  const resumen = useMemo(() => resumenVentasPorLink(filas), [filas]);

  return (
    <div className="space-y-5">
      <div className="min-w-0">
        <h2 className="text-h3 text-ink">Ventas por link</h2>
        <p className="mt-1 text-sm text-ink-2">
          Ventas que llegaron por el link de un miembro del equipo.
        </p>
      </div>

      <Card className="border-amber/40 bg-amber-soft/40">
        <div className="p-4 text-sm text-ink-2">
          <p className="font-semibold text-ink">
            Referencia interna de gestión
          </p>
          <p className="mt-1">
            Sirve para medir el rendimiento de los links (por ejemplo, los de las
            empleadas). <strong className="text-ink">No genera comisiones ni
            liquidaciones</strong>: la liquidación es exclusiva de las
            revendedoras. <span className="text-ink">“Cargó”</span> es la cuenta
            que registró la venta.
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card>
          <div className="p-4">
            <p className="text-xs uppercase tracking-wide text-ink-3">
              Ventas por link
            </p>
            <p className="mt-1 font-display text-2xl tabular text-ink">
              {resumen.cantidad}
            </p>
          </div>
        </Card>
        <Card>
          <div className="p-4">
            <p className="text-xs uppercase tracking-wide text-ink-3">Total</p>
            <p className="mt-1 font-display text-2xl tabular text-ink">
              {formatMoney(resumen.total)}
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {resumen.miembros} miembro{resumen.miembros === 1 ? "" : "s"} con ventas
            </p>
          </div>
        </Card>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-danger/30 bg-danger-soft/40 px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      {isLoading || cargandoEquipo ? (
        <p className="text-sm text-ink-3">Cargando ventas por link…</p>
      ) : filas.length === 0 ? (
        <EmptyState
          icon={Link2}
          title="Todavía no hay ventas por link"
          description="Cuando una venta llegue desde un link compartido, va a aparecer acá con su referencia."
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
                  <th className="px-4 py-3 font-semibold">Miembro</th>
                  <th className="px-4 py-3 font-semibold">Rol</th>
                  <th className="px-4 py-3 font-semibold">Cargó</th>
                  <th className="px-4 py-3 text-right font-semibold">Ventas</th>
                  <th className="px-4 py-3 text-right font-semibold">Total</th>
                  <th className="px-4 py-3 text-right font-semibold">Última</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((fila) => (
                  <tr key={fila.ref} className="border-b border-line/60 last:border-0">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">
                        {fila.nombre ?? "Miembro del equipo"}
                      </p>
                      <p className="font-mono text-[11px] text-ink-3">
                        {fila.ref.slice(0, 8)}…
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{fila.rol ?? "sin rol"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-2">
                      {fila.cargadoPorNombre ??
                        (fila.cargadoPor ? "Miembro del equipo" : "—")}
                    </td>
                    <td className="px-4 py-3 text-right tabular text-ink">
                      {fila.cantidad}
                    </td>
                    <td className="px-4 py-3 text-right tabular font-semibold text-ink">
                      {formatMoney(fila.total)}
                    </td>
                    <td className="px-4 py-3 text-right tabular text-ink-2">
                      {fechaCorta(fila.ultimaFecha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
