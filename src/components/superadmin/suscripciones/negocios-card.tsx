"use client";

import { useMemo, useState } from "react";
import { RefreshCw, Search, Store, Wallet } from "lucide-react";

import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { formatDateShort } from "@/lib/format";
import {
  etiquetaEstadoSuscripcion,
  formatearArs,
  textoDiasRestantes,
  type EstadoSuscripcion,
} from "@/lib/suscripcion";
import type { NegocioAdmin } from "@/lib/suscripcionNube";
import { AvisoErrorCarga, AvisoSqlFase4 } from "./avisos";
import { filtrarNegocios, textoMotivoBloqueo, textoUso } from "./panelHelpers";

/**
 * Bloque "Negocios": estado de cada negocio del negocio (dueño, plan, saldo,
 * uso) y acceso a la carga de saldo prepago.
 *
 * Solo muestra datos administrativos (nada de clientes, ventas ni PIN).
 */

function tonoEstado(estado: EstadoSuscripcion): BadgeTone {
  if (estado === "activo") return "accent";
  if (estado === "trial") return "amber";
  return "danger";
}

/** "Licencia Founder · 12/03/2027 · motivo" para el badge y la fila. */
function textoLicencia(sus: NegocioAdmin["suscripcion"]): string {
  const partes = ["Licencia Founder"];
  if (sus.lifetimeOtorgadoEn) partes.push(formatDateShort(sus.lifetimeOtorgadoEn));
  if (sus.lifetimeMotivo) partes.push(sus.lifetimeMotivo);
  return partes.join(" · ");
}

export interface NegociosCardProps {
  negocios: NegocioAdmin[];
  cargando: boolean;
  error: string | null;
  sinSql: boolean;
  onRecargar: () => Promise<void>;
  onCargarSaldo: (negocio: NegocioAdmin) => void;
}

export function NegociosCard({
  negocios,
  cargando,
  error,
  sinSql,
  onRecargar,
  onCargarSaldo,
}: NegociosCardProps) {
  const [busqueda, setBusqueda] = useState("");
  const filtrados = useMemo(
    () => filtrarNegocios(negocios, busqueda),
    [negocios, busqueda],
  );

  return (
    <Card>
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-h2 text-ink">Negocios</h2>
            <p className="mt-0.5 text-sm text-ink-3">
              Estado, plan, saldo y uso de cada negocio.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void onRecargar()}
            loading={cargando}
            iconLeft={<RefreshCw className="h-4 w-4" />}
          >
            Recargar
          </Button>
        </div>

        {sinSql ? (
          <AvisoSqlFase4 detalle="Mientras tanto la billetera de cada negocio no está disponible." />
        ) : (
          <>
            <Field label="Buscar negocio" htmlFor="sus-buscar-negocio">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <Input
                  id="sus-buscar-negocio"
                  value={busqueda}
                  onChange={(evento) => setBusqueda(evento.target.value)}
                  placeholder="Nombre, slug o email del dueño"
                  className="pl-9"
                  autoComplete="off"
                />
              </div>
            </Field>

            {cargando ? (
              <ListSkeleton rows={3} />
            ) : error ? (
              <AvisoErrorCarga
                texto={error}
                onReintentar={() => void onRecargar()}
                reintentando={cargando}
              />
            ) : negocios.length === 0 ? (
              <EmptyState
                icon={Store}
                title="Todavía no hay negocios"
                description="Cuando una cuenta cree su negocio con el onboarding, va a aparecer acá."
              />
            ) : filtrados.length === 0 ? (
              <p className="rounded-md border border-line bg-surface-2/40 px-3 py-3 text-sm text-ink-2">
                Ningún negocio coincide con “{busqueda.trim()}”.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {filtrados.map((negocio) => {
                  const sus = negocio.suscripcion;
                  const plan = negocio.plan;
                  const bloqueo = sus.bloqueada
                    ? textoMotivoBloqueo(sus.motivo)
                    : null;
                  const vencida = sus.estadoEfectivo === "vencido";

                  return (
                    <li
                      key={negocio.id}
                      className="flex flex-col gap-4 py-4 xl:flex-row xl:items-start xl:justify-between xl:gap-6"
                    >
                      <div className="min-w-0 flex-1 space-y-1 xl:min-w-[280px]">
                        {/* Fila 1: Nombre del negocio + badges de estado */}
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-h2 text-ink truncate">
                            {negocio.nombreNegocio}
                          </p>
                          {sus.esLifetime ? (
                            <Badge
                              tone="amber"
                              className="border border-amber/40 shrink-0"
                              title={textoLicencia(sus)}
                            >
                              FOUNDER
                            </Badge>
                          ) : null}
                          <Badge tone={tonoEstado(sus.estadoEfectivo)} className="shrink-0">
                            {etiquetaEstadoSuscripcion(sus.estadoEfectivo)}
                          </Badge>
                          {bloqueo ? (
                            <Badge tone="danger" className="shrink-0">{bloqueo}</Badge>
                          ) : null}
                        </div>

                        {/* Fila 2: Dueño */}
                        <p className="text-sm text-ink-2 truncate">
                          <span className="font-medium text-ink">
                            {negocio.dueno.nombre ?? "Sin nombre"}
                          </span>
                          {negocio.dueno.email
                            ? ` · ${negocio.dueno.email}`
                            : " · Sin email"}
                        </p>
                        {negocio.dueno.telefono ? (
                          <p className="text-xs text-ink-3 truncate">
                            WhatsApp {negocio.dueno.telefono}
                          </p>
                        ) : null}
                        {sus.esLifetime ? (
                          <p className="text-xs font-semibold text-amber truncate">
                            {textoLicencia(sus)}
                          </p>
                        ) : null}
                        {negocio.slug ? (
                          <p className="truncate font-mono text-xs text-ink-3">
                            /catalogo/{negocio.slug}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between xl:flex-col xl:items-end xl:gap-4 w-full xl:w-auto xl:min-w-[320px]">
                        <dl className="grid grid-cols-2 gap-x-5 gap-y-2 text-sm xl:grid-cols-4 xl:min-w-[420px] w-full">
                          <div className="min-w-0">
                            <dt className="text-ink-3">Plan</dt>
                            <dd className="font-medium text-ink-2 truncate">
                              {plan
                                ? sus.esLifetime
                                  ? `${plan.nombre} · sin cargo`
                                  : `${plan.nombre} · ${formatearArs(plan.precioUsd)}/mes`
                                : "Sin plan"}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-ink-3">Saldo</dt>
                            <dd className="font-medium text-ink tabular truncate">
                              {sus.esLifetime
                                ? "Sin cargo"
                                : formatearArs(sus.saldoDisponible)}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-ink-3">Vencimiento</dt>
                            <dd
                              className={
                                vencida
                                  ? "font-medium text-danger truncate"
                                  : "font-medium text-ink-2 truncate"
                              }
                            >
                              {sus.esLifetime || sus.esGratis
                                ? "Sin vencimiento"
                                : textoDiasRestantes(sus.diasRestantes, vencida)}
                              {sus.fechaVencimiento &&
                              !sus.esLifetime &&
                              !sus.esGratis ? (
                                <span className="block text-xs font-normal text-ink-3">
                                  {formatDateShort(sus.fechaVencimiento)}
                                </span>
                              ) : null}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-ink-3">Equipo</dt>
                            <dd className="font-medium text-ink-2 truncate">
                              {textoUso(negocio.uso)}
                            </dd>
                          </div>
                        </dl>

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onCargarSaldo(negocio)}
                          disabled={sus.esLifetime}
                          title={
                            sus.esLifetime
                              ? "Licencia Founder: no requiere ni admite recarga de saldo."
                              : undefined
                          }
                          className="w-full shrink-0 xl:w-auto"
                          iconLeft={<Wallet className="h-4 w-4" />}
                        >
                          {sus.esLifetime ? "Founder · sin recarga" : "Cargar saldo"}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </Card>
  );
}