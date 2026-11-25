"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Package, RefreshCw } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { EntregaTenenciaSheet } from "@/components/admin/entrega-tenencia-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSkeleton } from "@/components/ui/skeleton";
import {
  informeTenenciaVacio,
  resumenTenencia,
  type InformeTenencia,
  type TenenciaProducto,
} from "@/lib/tenenciaStock";
import { listarTenencia } from "@/lib/tenenciaStockNube";

/**
 * Informe interno de tenencia/consignación por revendedora (Fase 92).
 *
 * Una sola RPC al abrir, cacheada 5 min en memoria; refresco manual. Sin
 * polling ni consultas por producto.
 */

const TTL_MS = 5 * 60 * 1000;
let cache: { clave: string; guardadoEn: number; informe: InformeTenencia } | null =
  null;

export function InformeTenencia() {
  const { negocio, esAdmin } = useAcceso();
  const [informe, setInforme] = useState<InformeTenencia>(() =>
    informeTenenciaVacio(),
  );
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [sinSql, setSinSql] = useState(false);
  const [sheet, setSheet] = useState<{
    producto: TenenciaProducto;
    modo: "entrega" | "devolucion";
    revendedorId: string | null;
  } | null>(null);

  const cargar = useCallback(
    async (forzar = false) => {
      const negocioId = negocio.id;
      if (!negocioId) {
        setCargando(false);
        return;
      }

      const clave = negocioId;
      if (
        !forzar &&
        cache &&
        cache.clave === clave &&
        Date.now() - cache.guardadoEn < TTL_MS
      ) {
        setInforme(cache.informe);
        setCargando(false);
        return;
      }

      setCargando(true);
      const resultado = await listarTenencia(clave);
      setCargando(false);

      if (!resultado.ok) {
        setSinSql(resultado.motivo === "sin_sql");
        setError(resultado.error ?? "No pudimos leer la tenencia.");
        return;
      }

      setError("");
      setSinSql(false);
      setInforme(resultado.informe);
      cache = { clave, guardadoEn: Date.now(), informe: resultado.informe };
    },
    [negocio.id],
  );

  useEffect(() => {
    if (!esAdmin || !negocio.id) return;
    void cargar();
  }, [cargar, esAdmin, negocio.id]);

  if (!esAdmin) {
    return (
      <p className="text-sm text-ink-2">
        Esta sección es sólo para la dueña del negocio.
      </p>
    );
  }

  const resumen = resumenTenencia(informe);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-h3 text-ink">Tenencia por revendedora</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Unidades del stock que están en mano de cada revendedora, sin vender.
            Entregar no cambia el total; vender descuenta total y tenencia.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void cargar(true)}
          loading={cargando}
          iconLeft={<RefreshCw className="h-4 w-4" />}
        >
          Actualizar
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <div className="p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
              Productos
            </p>
            <p className="tabular mt-1 font-display text-2xl text-ink">
              {resumen.productos}
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {resumen.conTenencia} con unidades en mano
            </p>
          </div>
        </Card>
        <Card>
          <div className="p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
              Unidades en mano
            </p>
            <p className="tabular mt-1 font-display text-2xl text-ink">
              {resumen.unidadesEnMano}
            </p>
            <p className="mt-1 text-xs text-ink-3">de todo el equipo</p>
          </div>
        </Card>
        <Card>
          <div className="p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3">
              Disponible en depósito
            </p>
            <p className="tabular mt-1 font-display text-2xl text-ink">
              {resumen.unidadesDisponibles}
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {resumen.conDisponibleNegativo > 0
                ? `${resumen.conDisponibleNegativo} producto(s) con saldo negativo`
                : "Stock total menos lo que está en mano"}
            </p>
          </div>
        </Card>
      </div>

      {sinSql ? (
        <p className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
          Falta aplicar la Fase 92 en Supabase (
          <code className="rounded bg-paper/60 px-1 text-xs">
            supabase/sql/fase92-tenencia-revendedoras.sql
          </code>
          ). El informe queda en modo lectura.
        </p>
      ) : null}

      {error && !sinSql ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {resumen.conSaldoNegativo > 0 ? (
        <p className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-amber"
          />
          Hay revendedoras con saldo negativo (vendieron más de lo asignado).
          Revisá las entregas o registrá un ajuste.
        </p>
      ) : null}

      {cargando && informe.productos.length === 0 ? (
        <ListSkeleton rows={4} />
      ) : informe.productos.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Sin productos para mostrar"
          description="Cuando cargues productos activos, acá vas a poder entregarlos a tus revendedoras."
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {informe.productos.map((producto) => (
              <li key={producto.id} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">
                      {producto.nombre}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-3">
                      Total {producto.stockTotal} · En mano {producto.enMano} ·
                      Disponible{" "}
                      <span
                        className={
                          producto.disponible < 0
                            ? "font-semibold text-danger"
                            : "font-semibold text-ink-2"
                        }
                      >
                        {producto.disponible}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {producto.disponible < 0 ? (
                      <Badge tone="danger">Saldo negativo</Badge>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSheet({
                          producto,
                          modo: "entrega",
                          revendedorId: null,
                        })
                      }
                      disabled={producto.disponible <= 0}
                    >
                      Entregar
                    </Button>
                  </div>
                </div>

                {producto.revendedoras.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {producto.revendedoras.map((revendedora) => (
                      <button
                        key={revendedora.revendedorId}
                        type="button"
                        onClick={() =>
                          setSheet({
                            producto,
                            modo: "devolucion",
                            revendedorId: revendedora.revendedorId,
                          })
                        }
                        className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink-2 hover:border-line-strong hover:text-ink"
                        title={`Devolver mercadería de ${revendedora.nombre}`}
                      >
                        <span className="font-medium text-ink">
                          {revendedora.nombre}
                        </span>
                        <span className="tabular font-semibold">
                          {revendedora.cantidad}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-3">
                    Nadie tiene unidades de este producto en mano.
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-ink-3">
        Tocá el nombre de una revendedora para registrar una devolución al
        depósito. Los movimientos quedan auditados.
      </p>

      <EntregaTenenciaSheet
        open={Boolean(sheet)}
        onClose={() => setSheet(null)}
        producto={sheet?.producto ?? null}
        revendedoras={informe.revendedoras}
        modoInicial={sheet?.modo ?? "entrega"}
        revendedorInicial={sheet?.revendedorId ?? null}
        onDone={() => void cargar(true)}
      />
    </div>
  );
}
