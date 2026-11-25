"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { formatearArs, type PlanSuscripcion } from "@/lib/suscripcion";
import { formatearMoneda } from "@/lib/monedas";
import {
  arsDesdeUsd,
  cotizacionConvertible,
  equivalenciasDeUsd,
  usdDesdeArs,
} from "@/lib/preciosPlan";
import { MONEDAS_TASAS } from "@/lib/cotizacion";
import {
  actualizarPlan,
  crearPlan,
  eliminarPlan as eliminarPlanNube,
} from "@/lib/suscripcionNube";
import { useCotizacionPanel } from "@/components/cotizacion/use-cotizacion-panel";
import { EstadoTasas } from "@/components/cotizacion/estado-tasas";
import { AvisoErrorCarga, AvisoSqlFase4 } from "./avisos";
import { mensajeErrorPlan, validarPlanFormulario } from "./panelHelpers";

/**
 * Bloque "Planes" del panel de suscripciones: alta, edición y pausa.
 *
 * El precio comercial se edita en **USD** y se guarda en ARS con el dólar blue
 * vigente (`planes.precio_usd` sigue conteniendo ARS). Los límites nunca pueden
 * ser negativos: la validación se hace acá y la base vuelve a validar.
 */

interface FormularioPlan {
  id: string | null;
  nombre: string;
  /** Precio mensual en USD (se convierte a ARS al guardar). */
  precioUsd: string;
  limiteEmpleados: string;
  limiteRevendedores: string;
  diasDuracion: string;
}

const FORM_VACIO: FormularioPlan = {
  id: null,
  nombre: "",
  precioUsd: "50",
  limiteEmpleados: "1",
  limiteRevendedores: "2",
  diasDuracion: "30",
};

type CampoPlan = keyof Omit<FormularioPlan, "id">;

export interface PlanesCardProps {
  planes: PlanSuscripcion[];
  cargando: boolean;
  error: string | null;
  sinSql: boolean;
  /** Recarga la lista desde la nube después de guardar. */
  onRecargar: () => Promise<void>;
}

export function PlanesCard({
  planes,
  cargando,
  error,
  sinSql,
  onRecargar,
}: PlanesCardProps) {
  const { toast } = useToast();
  const {
    cotizacion,
    tasas,
    simulado,
    cargando: cargandoCotizacion,
  } = useCotizacionPanel();
  /** ¿Podemos convertir USD ⇄ ARS con la cotización actual? */
  const cotizacionLista = cotizacionConvertible(cotizacion);
  const [formulario, setFormulario] = useState<FormularioPlan | null>(null);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [alternando, setAlternando] = useState<string | null>(null);
  const [eliminando, setEliminando] = useState<string | null>(null);

  /** Equivalencias del precio que se está tipeando (en USD). */
  const usdFormulario = Number(
    String(formulario?.precioUsd ?? "").replace(",", "."),
  );
  const equivalenciasFormulario =
    Number.isFinite(usdFormulario) && usdFormulario > 0
      ? equivalenciasDeUsd(usdFormulario, tasas)
      : null;

  const abrirNuevo = () => {
    setErrorForm(null);
    setFormulario({ ...FORM_VACIO });
  };

  const abrirEdicion = (plan: PlanSuscripcion) => {
    setErrorForm(null);
    const usd = Math.round(usdDesdeArs(plan.precioUsd, tasas) * 100) / 100;
    setFormulario({
      id: plan.id,
      nombre: plan.nombre,
      precioUsd: String(usd),
      limiteEmpleados: String(plan.limiteEmpleados),
      limiteRevendedores: String(plan.limiteRevendedores),
      diasDuracion: String(plan.diasDuracion),
    });
  };

  const cerrarFormulario = () => {
    if (guardando) return;
    setFormulario(null);
    setErrorForm(null);
  };

  const cambiarCampo = (campo: CampoPlan, valor: string) => {
    setFormulario((actual) =>
      actual ? { ...actual, [campo]: valor } : actual,
    );
  };

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!formulario) return;

    if (!cotizacionLista) {
      setErrorForm(
        "Necesitamos el dólar blue para convertir el precio a ARS. Actualizá la cotización en el panel de Cotizaciones.",
      );
      return;
    }

    if (simulado) {
      setErrorForm(
        "Hay un blue simulado activo. Quitá la simulación en Cotizaciones para guardar valores reales.",
      );
      return;
    }

    // El formulario está en USD: se guarda el ARS equivalente al blue vigente.
    const usd = Number(String(formulario.precioUsd).replace(",", "."));
    const validado = validarPlanFormulario({
      ...formulario,
      precioUsd: arsDesdeUsd(usd, tasas),
    });
    if (!validado.ok || !validado.plan) {
      setErrorForm(validado.error ?? "Revisá los datos del plan.");
      return;
    }

    setGuardando(true);
    setErrorForm(null);

    const resultado = formulario.id
      ? await actualizarPlan(formulario.id, validado.plan)
      : await crearPlan(validado.plan);

    setGuardando(false);

    if (!resultado.ok) {
      if (resultado.error) {
        console.warn("[planes] no se pudo guardar:", resultado.error);
      }
      const mensaje = mensajeErrorPlan(resultado.error);
      setErrorForm(mensaje);
      toast({
        title: "No pudimos guardar el plan",
        description: mensaje,
        tone: "error",
      });
      return;
    }

    toast({
      title: formulario.id ? "Plan actualizado" : "Plan creado",
      description: `${validado.plan.nombre} · ${formatearArs(validado.plan.precioUsd)}/mes`,
      tone: "success",
    });
    setFormulario(null);
    await onRecargar();
  };

  const alternarActivo = async (plan: PlanSuscripcion) => {
    const estaActivo = plan.activo !== false;
    const nuevoEstado = !estaActivo;

    setAlternando(plan.id);
    const resultado = await actualizarPlan(plan.id, { activo: nuevoEstado });
    setAlternando(null);

    if (!resultado.ok) {
      if (resultado.error) {
        console.warn("[planes] no se pudo cambiar el estado:", resultado.error);
      }
      toast({
        title: nuevoEstado ? "No pudimos activar el plan" : "No pudimos desactivar el plan",
        description: mensajeErrorPlan(resultado.error),
        tone: "error",
      });
      return;
    }

    toast({
      title: nuevoEstado ? "Plan activado" : "Plan desactivado",
      description: plan.nombre,
      tone: "success",
    });
    await onRecargar();
  };

  const eliminarPlan = async (plan: PlanSuscripcion) => {
    const confirmado = window.confirm(
      `¿Seguro que querés eliminar el plan "${plan.nombre}"? Esta acción no se puede deshacer. Si tiene suscripciones, el sistema te va a pedir desactivarlo.`,
    );

    if (!confirmado) return;

    setEliminando(plan.id);
    const resultado = await eliminarPlanNube(plan.id);
    setEliminando(null);

    if (!resultado.ok) {
      if (resultado.error) {
        console.warn("[planes] no se pudo eliminar:", resultado.error);
      }
      const mensaje =
        resultado.motivo === "con_suscripciones"
          ? "El plan tiene suscripciones asociadas. Desactivalo para ocultarlo sin romper a los negocios que lo usan."
          : resultado.motivo === "ultimo"
            ? "No podés eliminar el último plan: tiene que quedar al menos uno."
            : resultado.motivo === "no_existe"
              ? "El plan ya no existe. Recargá la lista."
              : resultado.motivo === "sin_sql"
                ? "Falta aplicar la Fase 89 en Supabase (supabase/sql/fase89-planes-plazos.sql)."
                : mensajeErrorPlan(resultado.error);
      toast({
        title: "No pudimos eliminar el plan",
        description: mensaje,
        tone: "error",
      });
      return;
    }

    toast({
      title: "Plan eliminado",
      description: plan.nombre,
      tone: "success",
    });
    await onRecargar();
  };

  return (
    <Card>
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-h2 text-ink">Planes</h2>
            <p className="mt-0.5 text-sm text-ink-3">
              Precio comercial en USD; se guarda el ARS equivalente al dólar
              blue y ese es el importe que cobra la landing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <EstadoTasas cotizacion={cotizacion} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void onRecargar()}
              loading={cargando}
              iconLeft={<RefreshCw className="h-4 w-4" />}
            >
              Recargar
            </Button>
            <Button
              size="sm"
              onClick={abrirNuevo}
              disabled={sinSql}
              title={sinSql ? "Falta aplicar el SQL de la Fase 4" : undefined}
              iconLeft={<Plus className="h-4 w-4" />}
            >
              Nuevo plan
            </Button>
          </div>
        </div>

        {!sinSql && (!cotizacionLista || simulado) ? (
          <p className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-amber"
            />
            <span>
              {simulado
                ? "Hay un blue simulado activo: los importes son de prueba y no se puede guardar. Quitá la simulación en Cotizaciones."
                : cargandoCotizacion
                  ? "Leyendo la cotización del dólar blue…"
                  : "No tenemos el dólar blue: no se puede convertir el precio a ARS. Actualizá la cotización en Cotizaciones."}
            </span>
          </p>
        ) : null}

        {sinSql ? (
          <AvisoSqlFase4 detalle="Mientras tanto no se pueden crear ni editar planes." />
        ) : (
          <>
            {formulario ? (
              <form
                onSubmit={guardar}
                className="space-y-3 rounded-md border border-line bg-surface-2/40 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">
                    {formulario.id ? "Editar plan" : "Nuevo plan"}
                  </h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={cerrarFormulario}
                    disabled={guardando}
                    aria-label="Cerrar formulario de plan"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label="Nombre"
                    htmlFor="plan-nombre"
                    required
                    className="sm:col-span-2"
                  >
                    <Input
                      id="plan-nombre"
                      value={formulario.nombre}
                      onChange={(evento) =>
                        cambiarCampo("nombre", evento.target.value)
                      }
                      placeholder="Ej. Emprendedor"
                      autoComplete="off"
                      required
                    />
                  </Field>

                  <Field label="Precio mensual (USD)" htmlFor="plan-precio">
                    <Input
                      id="plan-precio"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={formulario.precioUsd}
                      onChange={(evento) =>
                        cambiarCampo("precioUsd", evento.target.value)
                      }
                      placeholder="50"
                    />
                    <p className="mt-1 text-xs text-ink-3">
                      {equivalenciasFormulario ? (
                        <>
                          Se guarda como{" "}
                          <strong className="font-semibold text-ink-2">
                            {formatearMoneda(equivalenciasFormulario.ARS, "ARS")}
                          </strong>{" "}
                          (blue{" "}
                          {formatearMoneda(cotizacion.arsPorUsd, "ARS")})
                          {MONEDAS_TASAS.map(
                            (moneda) =>
                              ` · ${formatearMoneda(
                                equivalenciasFormulario[moneda],
                                moneda,
                              )}`,
                          ).join("")}
                        </>
                      ) : (
                        "Sin cotización no se puede calcular el ARS."
                      )}
                    </p>
                  </Field>

                  <Field label="Duración (días)" htmlFor="plan-dias">
                    <Input
                      id="plan-dias"
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      value={formulario.diasDuracion}
                      onChange={(evento) =>
                        cambiarCampo("diasDuracion", evento.target.value)
                      }
                    />
                  </Field>

                  <Field
                    label="Límite de empleadas"
                    htmlFor="plan-empleados"
                  >
                    <Input
                      id="plan-empleados"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={formulario.limiteEmpleados}
                      onChange={(evento) =>
                        cambiarCampo("limiteEmpleados", evento.target.value)
                      }
                    />
                  </Field>

                  <Field
                    label="Límite de revendedoras"
                    htmlFor="plan-revendedores"
                  >
                    <Input
                      id="plan-revendedores"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={formulario.limiteRevendedores}
                      onChange={(evento) =>
                        cambiarCampo("limiteRevendedores", evento.target.value)
                      }
                    />
                  </Field>
                </div>

                {errorForm ? (
                  <p
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft/50 px-3 py-2 text-sm text-danger"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{errorForm}</span>
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button type="submit" loading={guardando}>
                    {formulario.id ? "Guardar cambios" : "Crear plan"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={cerrarFormulario}
                    disabled={guardando}
                  >
                    Cancelar
                  </Button>
                </div>
              </form>
            ) : null}

            {cargando ? (
              <ListSkeleton rows={2} />
            ) : error ? (
              <AvisoErrorCarga
                texto={error}
                onReintentar={() => void onRecargar()}
                reintentando={cargando}
              />
            ) : planes.length === 0 ? (
              <p className="rounded-md border border-line bg-surface-2/40 px-3 py-3 text-sm text-ink-2">
                Todavía no hay planes. Creá el primero con “Nuevo plan”.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {planes.map((plan) => {
                  const activo = plan.activo !== false;
                  return (
                    <li
                      key={plan.id}
                      className="flex flex-col gap-3 py-3 md:flex-row md:items-center md:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-ink">{plan.nombre}</p>
                          <Badge tone={activo ? "accent" : "outline"}>
                            {activo ? "Activo" : "Inactivo"}
                          </Badge>
                        </div>
                        <p className="text-sm text-ink-2">
                          <span className="font-semibold text-ink">
                            {formatearArs(plan.precioUsd)}
                          </span>{" "}
                          / mes ·{" "}
                          <span className="text-ink-3">
                            ≈ {formatearMoneda(usdDesdeArs(plan.precioUsd, tasas), "USD")} al blue
                          </span>{" "}
                          · {plan.diasDuracion} días
                        </p>
                        <p className="text-sm text-ink-3">
                          {plan.limiteEmpleados} empleadas ·{" "}
                          {plan.limiteRevendedores} revendedoras
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => abrirEdicion(plan)}
                          disabled={alternando !== null || eliminando !== null}
                          iconLeft={<Pencil className="h-4 w-4" />}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void alternarActivo(plan)}
                          loading={alternando === plan.id}
                          disabled={
                            alternando !== null && alternando !== plan.id
                          }
                        >
                          {activo ? "Desactivar" : "Activar"}
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => void eliminarPlan(plan)}
                          loading={eliminando === plan.id}
                          disabled={alternando !== null || eliminando !== null}
                          iconLeft={<Trash2 className="h-4 w-4" />}
                        >
                          Eliminar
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
