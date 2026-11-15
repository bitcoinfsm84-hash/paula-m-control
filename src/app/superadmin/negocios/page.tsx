"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Crown, RefreshCw, Settings2, Store } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { Card } from "@/components/ui/card";
import { ListSkeleton } from "@/components/ui/skeleton";
import { formatDateShort } from "@/lib/format";
import { formatearUsd } from "@/lib/suscripcion";
import {
  listarNegociosAdmin,
  marcarFounder,
  type NegocioAdmin,
} from "@/lib/suscripcionNube";
import { listarSaludNegocios } from "@/lib/saludNube";
import {
  actualizarModulos,
  MODULOS_DEFAULT,
  type ModulosNegocio,
} from "@/lib/modulosNube";
import { cn } from "@/lib/utils";

function tonoEstado(negocio: NegocioAdmin): BadgeTone {
  if (negocio.suscripcion.bloqueada) return "danger";
  if (negocio.suscripcion.estadoEfectivo === "trial") return "amber";
  if (negocio.suscripcion.estadoEfectivo === "activo") return "accent";
  return "neutral";
}

type NegocioVista = NegocioAdmin & { ultimaActividad?: string | null };

function diasDesde(fecha: string | null | undefined): number | null {
  if (!fecha) return null;
  const instante = new Date(fecha).getTime();
  if (!Number.isFinite(instante)) return null;
  return Math.max(0, Math.floor((Date.now() - instante) / 86_400_000));
}

function saludNegocio(negocio: NegocioVista): { tono: BadgeTone; etiqueta: string } {
  if (
    negocio.suscripcion.bloqueada ||
    negocio.suscripcion.estadoEfectivo === "vencido" ||
    negocio.suscripcion.motivo === "sin_saldo"
  ) {
    return { tono: "danger", etiqueta: "Crítico" };
  }
  if (
    negocio.suscripcion.estadoEfectivo === "trial" &&
    negocio.suscripcion.diasRestantes <= 7
  ) {
    return { tono: "amber", etiqueta: "En riesgo" };
  }
  const diasSinActividad = diasDesde(negocio.ultimaActividad);
  if (diasSinActividad !== null && diasSinActividad > 7) {
    return { tono: "amber", etiqueta: "En riesgo" };
  }
  return { tono: "accent", etiqueta: "Saludable" };
}

function etiquetaEstado(negocio: NegocioAdmin): string {
  if (negocio.suscripcion.bloqueada) return "Bloqueado";
  if (negocio.suscripcion.estadoEfectivo === "trial") return "Trial";
  if (negocio.suscripcion.estadoEfectivo === "activo") return "Activo";
  return negocio.suscripcion.estadoEfectivo;
}

export default function NegociosPage() {
  const { toast } = useToast();
  const [negocios, setNegocios] = useState<NegocioVista[]>([]);
  const [founderOcupado, setFounderOcupado] = useState<string | null>(null);
  const [modulosPara, setModulosPara] = useState<NegocioVista | null>(null);
  const [modulosEdit, setModulosEdit] = useState<ModulosNegocio>(MODULOS_DEFAULT);
  const [guardandoModulos, setGuardandoModulos] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    const [resultado, salud] = await Promise.all([
      listarNegociosAdmin(),
      listarSaludNegocios(),
    ]);
    setCargando(false);
    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos leer los negocios.");
      setNegocios([]);
      return;
    }
    const ultimaActividad = new Map(
      salud.ok ? salud.negocios.map((fila) => [fila.negocioId, fila.ultimaActividad]) : [],
    );
    setError(null);
    setNegocios(
      resultado.negocios.map((negocio) => ({
        ...negocio,
        ultimaActividad: ultimaActividad.get(negocio.id) ?? null,
      })),
    );
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const alternarFounder = async (negocio: NegocioVista) => {
    setFounderOcupado(negocio.id);
    const resultado = await marcarFounder(
      negocio.id,
      !negocio.suscripcion.esLifetime,
    );
    setFounderOcupado(null);
    if (!resultado.ok) {
      toast({
        title: "No pudimos actualizar Founder",
        description: resultado.error,
        tone: "error",
      });
      return;
    }
    toast({
      title: resultado.esLifetime ? "Negocio Founder activado" : "Founder desactivado",
      tone: "success",
    });
    await cargar();
  };

  const abrirModulos = (negocio: NegocioVista) => {
    setModulosPara(negocio);
    setModulosEdit(negocio.modulos ?? MODULOS_DEFAULT);
  };

  const guardarModulos = async () => {
    if (!modulosPara) return;
    setGuardandoModulos(true);
    const resultado = await actualizarModulos(modulosPara.id, modulosEdit);
    setGuardandoModulos(false);
    if (!resultado.ok) {
      toast({
        title: "No pudimos guardar los módulos",
        description: resultado.error,
        tone: "error",
      });
      return;
    }
    toast({ title: "Módulos actualizados", tone: "success" });
    setModulosPara(null);
    await cargar();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin / Negocios"
        title="Negocios"
        subtitle="Cada cuenta, su dueño real y el estado de la suscripción."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void cargar()}
            loading={cargando}
            iconLeft={<RefreshCw className="h-4 w-4" />}
          >
            Actualizar
          </Button>
        }
      />

      {cargando && negocios.length === 0 ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <Card className="p-5 text-sm text-danger">{error}</Card>
      ) : negocios.length === 0 ? (
        <Card className="p-8 text-center">
          <Store className="mx-auto h-7 w-7 text-ink-3" aria-hidden="true" />
          <p className="mt-3 font-semibold text-ink">Todavía no hay negocios</p>
          <p className="mt-1 text-sm text-ink-2">
            Cuando se cree el primer negocio va a aparecer acá.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {negocios.map((negocio) => {
            const salud = saludNegocio(negocio);
            return (
            <Card key={negocio.id} className="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-3">
                    {negocio.slug ? `/catalogo/${negocio.slug}` : "Sin catálogo"}
                  </p>
                  <h2 className="mt-1 truncate font-display text-2xl text-ink">
                    {negocio.nombreNegocio}
                  </h2>
                  <p className="mt-1 truncate text-sm text-ink-2">
                    {negocio.dueno.nombre ?? "Sin nombre"} ·{" "}
                    {negocio.dueno.email ?? "Sin email"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    title={`Salud: ${salud.etiqueta}`}
                    aria-label={`Salud: ${salud.etiqueta}`}
                    className={
                      salud.tono === "danger"
                        ? "h-2.5 w-2.5 rounded-full bg-danger"
                        : salud.tono === "amber"
                          ? "h-2.5 w-2.5 rounded-full bg-amber"
                          : "h-2.5 w-2.5 rounded-full bg-accent"
                    }
                  />
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {negocio.suscripcion.esLifetime ? (
                      <Badge
                        tone="amber"
                        className="border border-amber/40"
                      >
                        FOUNDER
                      </Badge>
                    ) : null}
                    <Badge tone={tonoEstado(negocio)}>{etiquetaEstado(negocio)}</Badge>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-4">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-ink-3">
                    Plan
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {negocio.plan?.nombre ?? "Sin plan"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-ink-3">
                    Saldo
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {formatearUsd(negocio.suscripcion.saldoDisponible)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-ink-3">
                    Vence
                  </p>
                  <p className="mt-1 text-sm text-ink-2">
                    {negocio.suscripcion.fechaVencimiento
                      ? formatDateShort(negocio.suscripcion.fechaVencimiento)
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-ink-3">
                    Equipo
                  </p>
                  <p className="mt-1 text-sm text-ink-2">
                    {negocio.uso.empleados} empleadas · {negocio.uso.revendedores} rev.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                <p className="text-xs text-ink-3">
                  {negocio.creadoEn
                    ? `Desde ${formatDateShort(negocio.creadoEn)}`
                    : "Sin fecha"}
                </p>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={founderOcupado === negocio.id}
                    onClick={() => void alternarFounder(negocio)}
                    className="gap-1.5"
                    iconLeft={<Crown className="h-3.5 w-3.5" />}
                  >
                    {negocio.suscripcion.esLifetime ? "Quitar Founder" : "Hacer Founder"}
                  </Button>
                  <Link
                    href="/superadmin/ingresos"
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "sm" }),
                      "gap-1.5",
                    )}
                  >
                    Gestionar
                    <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
            );
          })}
        </div>
      )}

      <Sheet
        open={Boolean(modulosPara)}
        onClose={() => setModulosPara(null)}
        title="Módulos de la app"
        description={
          modulosPara
            ? `Feature flags de ${modulosPara.nombreNegocio}.`
            : "Feature flags del negocio."
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModulosPara(null)}>
              Cancelar
            </Button>
            <Button onClick={() => void guardarModulos()} loading={guardandoModulos}>
              Guardar módulos
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {(
            [
              ["catalogo", "Catálogo", "Productos, stock y link público."],
              ["variantes", "Variantes", "Colores y selector de variantes."],
              ["pitchMode", "Pitch Mode", "Modo presentación para inversores."],
            ] as const
          ).map(([clave, label, hint]) => {
            const activo = modulosEdit[clave];
            return (
              <button
                key={clave}
                type="button"
                role="switch"
                aria-checked={activo}
                onClick={() =>
                  setModulosEdit((actual) => ({ ...actual, [clave]: !activo }))
                }
                className="flex w-full items-center justify-between gap-4 rounded-lg border border-line px-4 py-3 text-left transition hover:bg-surface-2"
              >
                <span>
                  <span className="block text-sm font-semibold text-ink">{label}</span>
                  <span className="mt-0.5 block text-xs text-ink-2">{hint}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={
                    activo
                      ? "relative h-6 w-11 shrink-0 rounded-full bg-accent"
                      : "relative h-6 w-11 shrink-0 rounded-full bg-line-strong"
                  }
                >
                  <span
                    className={
                      activo
                        ? "absolute left-6 top-1 h-4 w-4 rounded-full bg-white shadow-sm"
                        : "absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow-sm"
                    }
                  />
                </span>
              </button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}
