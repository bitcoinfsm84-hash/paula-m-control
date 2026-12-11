"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Pencil, Plus, Power, RefreshCw, Trash2, X } from "lucide-react";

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
  validarPrecioPlanArs,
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
import {
  codigoPlanDesdeNombre,
  mensajeErrorPlan,
  validarPlanFormulario,
} from "./panelHelpers";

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
  codigo: string;
  /** Precio mensual en USD (se convierte a ARS al guardar). */
  precioUsd: string;
  limiteEmpleados: string;
  limiteRevendedores: string;
  limiteProductos: string;
  liberaLanding: boolean;
  temasLanding: string;
  disenosLanding: string;
  diasDuracion: string;
}

const FORM_VACIO: FormularioPlan = {
  id: null,
  nombre: "",
  codigo: "",
  precioUsd: "50",
  limiteEmpleados: "1",
  limiteRevendedores: "2",
  limiteProductos: "30",
  liberaLanding: false,
  temasLanding: "",
  disenosLanding: "",
  diasDuracion: "30",
};

type CampoPlan = keyof Omit<FormularioPlan, "id">;

/** Base de edición del precio (se comparte con PeriodosCard). */
type ModoBase = "usd" | "ars";
const CLAVE_MODO_BASE = "pm:sa:planes:base";

function leerModoBase(): ModoBase {
  if (typeof window === "undefined") return "usd";
  try {
    return window.localStorage.getItem(CLAVE_MODO_BASE) === "ars" ? "ars" : "usd";
  } catch {
    return "usd";
  }
}

function guardarModoBase(modo: ModoBase): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CLAVE_MODO_BASE, modo);
  } catch {
    /* storage bloqueado */
  }
}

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
    actualizar: actualizarCotizacion,
    simular,
  } = useCotizacionPanel();
  const [modoBase, setModoBase] = useState<ModoBase>("usd");
  /** ¿Podemos convertir USD ⇄ ARS con la cotización actual? */
  const cotizacionLista = cotizacionConvertible(cotizacion);
  const [formulario, setFormulario] = useState<FormularioPlan | null>(null);
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [alternando, setAlternando] = useState<string | null>(null);
  const [eliminando, setEliminando] = useState<string | null>(null);

  useEffect(() => {
    setModoBase(leerModoBase());
  }, []);

  const cambiarModoBase = (modo: ModoBase) => {
    if (modo === modoBase) return;
    setModoBase(modo);
    guardarModoBase(modo);
    setFormulario((actual) => {
      if (!actual) return actual;
      const valor = Number(String(actual.precioUsd).replace(",", "."));
      if (!Number.isFinite(valor)) return actual;
      // Al pasar a ARS sin cotización, usamos el ARS guardado del plan (no lo
      // convertimos con la referencia de $1.000).
      if (modo === "ars" && !cotizacionLista && actual.id) {
        const planActual = planes.find((item) => item.id === actual.id);
        if (planActual) {
          return { ...actual, precioUsd: String(Math.round(planActual.precioUsd)) };
        }
      }
      // USD → ARS con el blue; ARS → USD para mostrar la referencia.
      const convertido =
        modo === "ars" ? arsDesdeUsd(valor, tasas) : usdDesdeArs(valor, tasas);
      return {
        ...actual,
        precioUsd:
          modo === "ars"
            ? String(Math.round(convertido))
            : String(Math.round(convertido * 100) / 100),
      };
    });
  };

  /** Valor tipeado y su equivalente en USD (según la base elegida). */
  const valorFormulario = Number(
    String(formulario?.precioUsd ?? "").replace(",", "."),
  );
  const codigoFormulario = codigoPlanDesdeNombre(
    formulario?.codigo || formulario?.nombre || "",
  );
  const esGratisFormulario =
    codigoFormulario === "freemium" && valorFormulario === 0;
  const usdFormulario =
    modoBase === "usd" ? valorFormulario : usdDesdeArs(valorFormulario, tasas);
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
    setFormulario({
      id: plan.id,
      nombre: plan.nombre,
      codigo: plan.codigo ?? "",
      precioUsd:
        modoBase === "ars"
          ? String(Math.round(plan.precioUsd))
          : String(
              (plan.precioBaseUsd ??
                Math.round(usdDesdeArs(plan.precioUsd, tasas) * 100) / 100),
            ),
      limiteEmpleados: String(plan.limiteEmpleados),
      limiteRevendedores: String(plan.limiteRevendedores),
      limiteProductos: String(plan.limiteProductos ?? 30),
      liberaLanding: plan.liberaLanding === true,
      temasLanding: (plan.temasLanding ?? []).join(", "),
      disenosLanding: (plan.disenosLanding ?? []).join(", "),
      diasDuracion: String(plan.diasDuracion),
    });
  };

  const cerrarFormulario = () => {
    if (guardando) return;
    setFormulario(null);
    setErrorForm(null);
  };

  const cambiarCampo = (
    campo: CampoPlan,
    valor: string | boolean,
  ) => {
    setFormulario((actual) =>
      actual ? { ...actual, [campo]: valor } : actual,
    );
  };

  const separarLista = (valor: string): string[] =>
    valor
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!formulario) return;

    const valor = Number(String(formulario.precioUsd).replace(",", "."));
    if (!Number.isFinite(valor)) {
      setErrorForm("El precio tiene que ser un número.");
      return;
    }

    const codigo = codigoPlanDesdeNombre(
      formulario.codigo || formulario.nombre,
    );
    const esGratis = codigo === "freemium" && valor === 0;

    let ars: number;
    if (modoBase === "usd") {
      if (esGratis) {
        ars = 0;
      } else {
        if (!cotizacionLista) {
          setErrorForm(
            "Falta el dólar blue para convertir el precio. Actualizá la cotización o cambiá a Base ARS.",
          );
          return;
        }
        if (simulado) {
          setErrorForm(
            "Hay un blue simulado. Quitalo o cambiá a Base ARS para guardar valores reales.",
          );
          return;
        }
        ars = arsDesdeUsd(valor, tasas);
      }
    } else {
      ars = Math.round(valor);
    }

    const errorRango = validarPrecioPlanArs(ars, esGratis);
    if (errorRango) {
      setErrorForm(errorRango);
      return;
    }

    const validado = validarPlanFormulario({
      ...formulario,
      codigo,
      precioUsd: ars,
      limiteProductos: formulario.limiteProductos,
      liberaLanding: formulario.liberaLanding,
      temasLanding: separarLista(formulario.temasLanding),
      disenosLanding: separarLista(formulario.disenosLanding),
    });
    if (!validado.ok || !validado.plan) {
      setErrorForm(validado.error ?? "Revisá los datos del plan.");
      return;
    }

    // Fase 91: se guarda también el USD comercial. En modo USD es el valor
    // tipeado; en modo ARS se deriva con el blue real (o se conserva el que ya
    // estaba, si no hay cotización: nunca se inventa con la referencia).
    const planActual = formulario.id
      ? planes.find((item) => item.id === formulario.id)
      : undefined;
    const precioBaseUsd =
      modoBase === "usd"
        ? Math.round(valor * 100) / 100
        : cotizacionLista && !simulado
          ? Math.round(usdDesdeArs(ars, tasas) * 100) / 100
          : planActual?.precioBaseUsd ?? null;

    setGuardando(true);
    setErrorForm(null);

    const datosPlan = { ...validado.plan, precioBaseUsd };
    const resultado = formulario.id
      ? await actualizarPlan(formulario.id, datosPlan)
      : await crearPlan(datosPlan);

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
              La base ARS es la que se cobra; USD es la referencia comercial que
              se convierte con el dólar blue al guardar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Base de edición del precio del plan"
              className="flex items-center gap-1 rounded-full border border-line p-0.5"
            >
              {(["usd", "ars"] as const).map((modo) => (
                <button
                  key={modo}
                  type="button"
                  aria-pressed={modoBase === modo}
                  onClick={() => cambiarModoBase(modo)}
                  className={
                    modoBase === modo
                      ? "inline-flex min-h-[28px] items-center rounded-full bg-ink px-2.5 text-[11px] font-semibold text-paper"
                      : "inline-flex min-h-[28px] items-center rounded-full px-2.5 text-[11px] font-semibold text-ink-2 hover:text-ink"
                  }
                >
                  {modo === "usd" ? "Base USD" : "Base ARS"}
                </button>
              ))}
            </div>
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

        {!sinSql && modoBase === "usd" && (!cotizacionLista || simulado) ? (
          <div className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            <p className="flex items-start gap-2">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-amber"
              />
              <span>
                {simulado
                  ? "Hay un blue simulado activo: los importes son de prueba y no se puede guardar en USD."
                  : cargandoCotizacion
                    ? "Leyendo la cotización del dólar blue…"
                    : "No tenemos el dólar blue: no se puede convertir el precio a ARS."}
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2 pl-6">
              {simulado ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => simular(null)}
                >
                  Quitar simulación
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => void actualizarCotizacion()}
              >
                Actualizar cotización
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => cambiarModoBase("ars")}
              >
                Usar Base ARS
              </Button>
            </div>
          </div>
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

                  <Field
                    label="Código"
                    htmlFor="plan-codigo"
                    className="sm:col-span-2"
                    hint="Estable y único: freemium, pro, premium o uno propio. Si lo dejás vacío se deriva del nombre."
                  >
                    <Input
                      id="plan-codigo"
                      value={formulario.codigo}
                      onChange={(evento) =>
                        cambiarCampo("codigo", evento.target.value)
                      }
                      placeholder="freemium"
                      autoComplete="off"
                      maxLength={40}
                    />
                  </Field>

                  <Field
                    label={
                      modoBase === "usd"
                        ? "Precio mensual (USD)"
                        : "Precio mensual (ARS — se cobra)"
                    }
                    htmlFor="plan-precio"
                  >
                    <Input
                      id="plan-precio"
                      type="number"
                      min="0"
                      step={modoBase === "usd" ? "0.01" : "1"}
                      inputMode={modoBase === "usd" ? "decimal" : "numeric"}
                      value={formulario.precioUsd}
                      onChange={(evento) =>
                        cambiarCampo("precioUsd", evento.target.value)
                      }
                      placeholder={modoBase === "usd" ? "50" : "50000"}
                    />
                    <p className="mt-1 text-xs text-ink-3">
                      {esGratisFormulario ? (
                        "Plan gratis: no se cobra."
                      ) : equivalenciasFormulario ? (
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

                  <p className="rounded-md border border-line bg-surface-2/50 px-3 py-2 text-xs text-ink-2">
                    Este precio es la lista/fallback del plan. El precio real de
                    cada cupo Pro se edita en{" "}
                    <strong className="font-semibold text-ink">
                      Cobros Pro → Precios por tramo
                    </strong>
                    ; no se sincroniza automáticamente.
                  </p>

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

                  <Field
                    label="Límite de productos"
                    htmlFor="plan-productos"
                  >
                    <Input
                      id="plan-productos"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={formulario.limiteProductos}
                      onChange={(evento) =>
                        cambiarCampo("limiteProductos", evento.target.value)
                      }
                    />
                  </Field>
                </div>

                <div className="space-y-3 rounded-md border border-line bg-surface/60 p-3">
                  <label className="flex items-start gap-2 text-sm text-ink-2">
                    <input
                      type="checkbox"
                      checked={formulario.liberaLanding}
                      onChange={(evento) =>
                        cambiarCampo("liberaLanding", evento.target.checked)
                      }
                      className="mt-0.5 h-4 w-4 accent-accent"
                    />
                    <span>
                      <strong className="block text-ink">
                        Habilita landing pública
                      </strong>
                      Permite publicar `/[slug]` y usar el QR.
                    </span>
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field
                      label="Temas de landing"
                      htmlFor="plan-temas"
                      hint="IDs separados por coma. Vacío = herencia del plan."
                    >
                      <Input
                        id="plan-temas"
                        value={formulario.temasLanding}
                        onChange={(evento) =>
                          cambiarCampo("temasLanding", evento.target.value)
                        }
                        placeholder="libreta, noir, rose"
                        autoComplete="off"
                      />
                    </Field>
                    <Field
                      label="Diseños de landing"
                      htmlFor="plan-disenos"
                      hint="IDs separados por coma. Vacío = herencia del plan."
                    >
                      <Input
                        id="plan-disenos"
                        value={formulario.disenosLanding}
                        onChange={(evento) =>
                          cambiarCampo("disenosLanding", evento.target.value)
                        }
                        placeholder="clasico, editorial"
                        autoComplete="off"
                      />
                    </Field>
                  </div>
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
                          ARS / mes ·{" "}
                          <span className="text-ink-3">
                            {plan.precioBaseUsd != null
                              ? `≈ ${formatearMoneda(
                                  plan.precioBaseUsd,
                                  "USD",
                                )} guardado`
                              : cotizacionLista
                                ? `≈ ${formatearMoneda(
                                    usdDesdeArs(plan.precioUsd, tasas),
                                    "USD",
                                  )} de referencia`
                                : "USD s/ cotización"}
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
