"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Pencil, Plus, Power, RefreshCw, RotateCcw, Save, Trash2, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { EstadoTasas } from "@/components/cotizacion/estado-tasas";
import { useCotizacionPanel } from "@/components/cotizacion/use-cotizacion-panel";
import { formatMoney } from "@/lib/format";
import { formatearMoneda } from "@/lib/monedas";
import { MONEDAS_TASAS } from "@/lib/cotizacion";
import {
  arsDesdeUsd,
  cotizacionConvertible,
  equivalenciasDeUsd,
  usdDesdeArs,
} from "@/lib/preciosPlan";
import {
  DESCUENTO_POR_DURACION,
  DURACIONES_PLAN,
  PLANES_COMERCIALES,
  etiquetaDuracion,
  mesesDeDuracion,
  precioPeriodo,
  type DuracionPlan,
} from "@/lib/planesComerciales";
import {
  agregarPlazo,
  editarPlazo,
  eliminarPlazo,
  guardarPeriodosPlanV2,
  listarPeriodosAdminV2,
  setPlazoActivo,
  type PeriodoCatalogo,
  type PeriodosPlanAdmin,
} from "@/lib/periodosNube";
import { cn } from "@/lib/utils";

interface FilaPeriodo {
  descuento: string;
  precio: string;
  manual: boolean;
}

interface EditorPlan {
  /** Precio mensual en ARS: es lo que se guarda y lo que ve la landing. */
  base: string;
  /** Texto crudo mientras se edita en USD (para no pelear con el cursor). */
  baseUsd?: string;
  filas: Record<string, FilaPeriodo>;
}

/** Base de edición elegida (se recuerda en el dispositivo). */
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

/** ARS → texto USD sin ceros de más (para el input). */
function textoUsd(ars: string, arsPorUsd: number): string {
  const valor = Number(ars);
  if (!Number.isFinite(valor) || valor <= 0) return "";
  const usd = valor / (arsPorUsd > 0 ? arsPorUsd : 1);
  return String(Math.round(usd * 100) / 100);
}

function precioCalculado(
  base: number,
  dias: DuracionPlan,
  descuentoPct: number,
): number {
  const descuento = Math.min(95, Math.max(0, descuentoPct)) / 100;
  return Math.round(base * mesesDeDuracion(dias) * (1 - descuento));
}

function fallbackAdmin(): PeriodosPlanAdmin[] {
  const plazos: PeriodoCatalogo[] = DURACIONES_PLAN.map((dias, indice) => ({
    dias,
    activo: true,
    orden: indice + 1,
  }));

  return PLANES_COMERCIALES.map((plan, indice) => ({
    planId: `fallback-${indice}`,
    nombre: plan.nombre,
    precioBase: plan.precioArs,
    activo: true,
    plazos,
    precios: Object.fromEntries(
      DURACIONES_PLAN.map((dias) => [
        String(dias),
        precioPeriodo(plan, dias),
      ]),
    ),
    descuentos: Object.fromEntries(
      DURACIONES_PLAN.map((dias) => [
        String(dias),
        Math.round(
          (plan.descuentos?.[dias] ?? DESCUENTO_POR_DURACION[dias] ?? 0) * 100,
        ),
      ]),
    ),
  }));
}

function editorDesde(
  plan: PeriodosPlanAdmin,
  plazos: readonly PeriodoCatalogo[],
): EditorPlan {
  const base = plan.precioBase ?? plan.precios["30"] ?? 0;
  const filas: Record<string, FilaPeriodo> = {};

  for (const { dias } of plazos) {
    const descuento =
      plan.descuentos?.[String(dias)] ??
      Math.round((DESCUENTO_POR_DURACION[dias] ?? 0) * 100);
    const precio =
      plan.precios[String(dias)] ?? precioCalculado(base, dias, descuento);
    const esperado = precioCalculado(base, dias, descuento);
    filas[String(dias)] = {
      descuento: String(descuento),
      precio: String(precio),
      manual: Math.round(precio) !== esperado,
    };
  }

  return { base: String(base), filas };
}

function plazosFallback(): PeriodoCatalogo[] {
  return DURACIONES_PLAN.map((dias, indice) => ({
    dias,
    activo: true,
    orden: indice + 1,
  }));
}

/**
 * Matriz de descuentos por plazo (30/90/180/365 y los plazos del catálogo).
 *
 * El precio base y el porcentaje de cada plazo recalculan el total y el
 * equivalente mensual. Si se toca un total, esa fila queda en modo manual
 * hasta que se vuelva a calcular o se cambie el porcentaje.
 */
export function PeriodosCard() {
  const { toast } = useToast();
  const {
    cotizacion,
    original,
    tasas,
    simulado,
    cargando: cargandoCotizacion,
    actualizar: actualizarCotizacion,
    simular,
  } = useCotizacionPanel();
  const [planes, setPlanes] = useState<PeriodosPlanAdmin[]>([]);
  const [editores, setEditores] = useState<Record<string, EditorPlan>>({});
  const [plazos, setPlazos] = useState<PeriodoCatalogo[]>(plazosFallback);
  const [planAbierto, setPlanAbierto] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [guardadoExitoso, setGuardadoExitoso] = useState<string | null>(null);
  const [sinSql, setSinSql] = useState(false);
  const [faltanPlazos, setFaltanPlazos] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Acción de catálogo en curso (días) o de plan (id). */
  const [accionPlazo, setAccionPlazo] = useState<number | null>(null);
  const [nuevoDias, setNuevoDias] = useState("");
  const [plazoEditando, setPlazoEditando] = useState<{
    dias: number;
    valor: string;
  } | null>(null);
  /** Base de edición: USD (referencia comercial) o ARS (como se guarda). */
  const [modoBase, setModoBase] = useState<ModoBase>("usd");
  /** Si la cotización no sirve, en modo USD no se puede guardar. */
  const cotizacionLista = cotizacionConvertible(cotizacion);

  useEffect(() => {
    setModoBase(leerModoBase());
  }, []);

  const cambiarModoBase = (modo: ModoBase) => {
    setModoBase(modo);
    guardarModoBase(modo);
    // Al volver a USD, el valor se recalcula desde el ARS (descarta el buffer).
    setEditores((actual) =>
      Object.fromEntries(
        Object.entries(actual).map(([planId, editor]) => [
          planId,
          { ...editor, baseUsd: undefined },
        ]),
      ),
    );
  };

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const resultado = await listarPeriodosAdminV2();
    setCargando(false);

    if (!resultado.ok) {
      const fallback = fallbackAdmin();
      const fallbackPlazos = plazosFallback();
      setSinSql(Boolean(resultado.sinSql));
      setFaltanPlazos(Boolean(resultado.faltanPlazos));
      if (!resultado.sinSql) {
        setError(resultado.error ?? "No pudimos leer los precios.");
      }
      setPlanes(fallback);
      setPlazos(fallbackPlazos);
      setPlanAbierto(fallback[0]?.planId ?? null);
      setEditores(
        Object.fromEntries(
          fallback.map((plan) => [plan.planId, editorDesde(plan, fallbackPlazos)]),
        ),
      );
      return;
    }

    setSinSql(false);
    setFaltanPlazos(Boolean(resultado.faltanPlazos));
    const desdeRpc = resultado.planes[0]?.plazos ?? [];
    const listaPlazos = desdeRpc.length > 0 ? desdeRpc : plazosFallback();
    setPlanes(resultado.planes);
    setPlazos(listaPlazos);
    setPlanAbierto((actual) =>
      actual && resultado.planes.some((plan) => plan.planId === actual)
        ? actual
        : (resultado.planes[0]?.planId ?? null),
    );
    setEditores(
      Object.fromEntries(
        resultado.planes.map((plan) => [
          plan.planId,
          editorDesde(plan, listaPlazos),
        ]),
      ),
    );
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const actualizarFila = (
    planId: string,
    dias: DuracionPlan,
    cambio: Partial<FilaPeriodo> | ((fila: FilaPeriodo) => FilaPeriodo),
  ) => {
    setEditores((actual) => {
      const editor = actual[planId];
      if (!editor) return actual;
      const clave = String(dias);
      const filaActual = editor.filas[clave];
      if (!filaActual) return actual;
      const fila =
        typeof cambio === "function"
          ? cambio(filaActual)
          : { ...filaActual, ...cambio };
      return {
        ...actual,
        [planId]: { ...editor, filas: { ...editor.filas, [clave]: fila } },
      };
    });
  };

  const cambiarBase = (planId: string, valor: string) => {
    setEditores((actual) => {
      const editor = actual[planId];
      if (!editor) return actual;
      const base = Number(valor);
      const filas = { ...editor.filas };

      for (const { dias } of plazos) {
        const fila = filas[String(dias)];
        if (!fila || fila.manual) continue;
        const descuento = Number(fila.descuento);
        if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(descuento)) {
          continue;
        }
        filas[String(dias)] = {
          ...fila,
          precio: String(precioCalculado(base, dias, descuento)),
        };
      }

      return { ...actual, [planId]: { base: valor, baseUsd: undefined, filas } };
    });
  };

  /**
   * Edición en USD: el ARS se calcula con el blue vigente y es lo que se
   * guarda. Se conserva el texto crudo para que el cursor no salte.
   */
  const cambiarBaseUsd = (planId: string, valor: string) => {
    setEditores((actual) => {
      const editor = actual[planId];
      if (!editor) return actual;

      const usd = Number(String(valor).replace(",", "."));
      const valido = Number.isFinite(usd) && usd > 0;
      const ars = valido ? arsDesdeUsd(usd, tasas) : 0;
      const filas = { ...editor.filas };

      if (valido) {
        for (const { dias } of plazos) {
          const fila = filas[String(dias)];
          if (!fila || fila.manual) continue;
          const descuento = Number(fila.descuento);
          if (!Number.isFinite(descuento)) continue;
          filas[String(dias)] = {
            ...fila,
            precio: String(precioCalculado(ars, dias, descuento)),
          };
        }
      }

      return {
        ...actual,
        [planId]: { base: valido ? String(ars) : "", baseUsd: valor, filas },
      };
    });
  };

  const cambiarDescuento = (planId: string, dias: DuracionPlan, valor: string) => {
    const editor = editores[planId];
    const base = Number(editor?.base);
    const descuento = Number(valor);
    actualizarFila(planId, dias, (fila) => {
      const recalcular =
        Number.isFinite(base) &&
        base > 0 &&
        Number.isFinite(descuento) &&
        descuento >= 0 &&
        descuento <= 100;
      return {
        ...fila,
        descuento: valor,
        manual: false,
        precio: recalcular
          ? String(precioCalculado(base, dias, descuento))
          : fila.precio,
      };
    });
  };

  const cambiarPrecio = (planId: string, dias: DuracionPlan, valor: string) => {
    actualizarFila(planId, dias, { precio: valor, manual: true });
  };

  const recalcularFila = (planId: string, dias: DuracionPlan) => {
    const editor = editores[planId];
    if (!editor) return;
    const base = Number(editor.base);
    const descuento = Number(editor.filas[String(dias)]?.descuento);
    if (
      !Number.isFinite(base) ||
      base <= 0 ||
      !Number.isFinite(descuento) ||
      descuento < 0 ||
      descuento > 100
    ) {
      return;
    }
    actualizarFila(planId, dias, {
      manual: false,
      precio: String(precioCalculado(base, dias, descuento)),
    });
  };

  const guardar = async (plan: PeriodosPlanAdmin) => {
    if (plan.planId.startsWith("fallback-")) return;
    const editor = editores[plan.planId];
    if (!editor) return;

    if (modoBase === "usd" && !cotizacionLista) {
      toast({
        title: "Falta la cotización",
        description:
          "Para guardar en USD necesitamos el dólar blue. Actualizá la cotización y reintentá.",
        tone: "error",
      });
      return;
    }

    if (simulado && modoBase === "usd") {
      toast({
        title: "Simulación activa",
        description:
          "Quitá la simulación o cambiá a Base ARS para guardar valores reales.",
        tone: "error",
      });
      return;
    }

    if (plazos.length === 0) {
      toast({
        title: "Falta el catálogo de plazos",
        description:
          "Aplicá la Fase 89 en Supabase y recargá la página antes de guardar.",
        tone: "error",
      });
      return;
    }

    const base = Number(editor.base);
    if (!Number.isFinite(base) || base < 0) {
      toast({ title: "Precio base inválido", tone: "error" });
      return;
    }
    if (base === 0 || plan.nombre.trim().toLowerCase() === "freemium") {
      toast({
        title: "Plan gratuito",
        description:
          "Freemium no tiene precio base ni períodos. Editá sus topes en Planes.",
        tone: "info",
      });
      return;
    }

    const precios: Record<string, number> = {};
    const descuentos: Record<string, number> = {};

    for (const { dias } of plazos) {
      const fila = editor.filas[String(dias)];
      const descuento = Number(fila?.descuento);
      const precio = Number(fila?.precio);
      if (
        !Number.isFinite(descuento) ||
        descuento < 0 ||
        descuento > 100 ||
        !Number.isFinite(precio) ||
        precio <= 0
      ) {
        toast({
          title: "Revisá los valores",
          description: `${plan.nombre} · ${etiquetaDuracion(dias)}`,
          tone: "error",
        });
        return;
      }
      descuentos[String(dias)] = Math.round(descuento * 100) / 100;
      precios[String(dias)] = Math.round(precio);
    }

    // Fase 91: guardamos también el USD comercial cuando hay cotización real.
    // Si no hay (o hay simulación), conservamos el USD ya guardado: nunca se
    // inventa un valor con la referencia de $1.000.
    const planActual = planes.find((item) => item.planId === plan.planId);
    const usdBase = cotizacionConvertible(original)
      ? Math.round(
          usdDesdeArs(base, {
            arsPorUsd: original.arsPorUsd,
            unidadesPorUsd: original.tasas,
          }) * 100,
        ) / 100
      : planActual?.precioBaseUsd ?? null;

    setGuardando(plan.planId);
    setError(null);
    setGuardadoExitoso(null);
    const resultado = await guardarPeriodosPlanV2(
      plan.planId,
      Math.round(base),
      descuentos,
      precios,
      usdBase,
    );
    setGuardando(null);

    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos guardar la matriz.");
      toast({
        title: "No pudimos guardar",
        description: resultado.error,
        tone: "error",
      });
      return;
    }

    setGuardadoExitoso(plan.planId);
    setPlanes((actual) =>
      actual.map((item) =>
        item.planId === plan.planId
          ? {
              ...item,
              precioBase: Math.round(base),
              precioBaseUsd: usdBase,
              precios,
              descuentos,
            }
          : item,
      ),
    );
    toast({
      title: "Matriz actualizada",
      description: "La landing toma los cambios en la próxima visita.",
      tone: "success",
    });
  };

  const mensajeCatalogo = (motivo: string | undefined): string => {
    switch (motivo) {
      case "base":
        return "El plazo de 30 días es la base mensual: no se puede apagar, renombrar ni eliminar.";
      case "ultimo":
        return "Tiene que quedar al menos un plazo en el catálogo.";
      case "existe":
        return "Ya existe un plazo con esos días.";
      case "no_existe":
        return "Ese plazo ya no existe. Recargá la lista.";
      case "dias":
        return "Usá una cantidad de días entre 7 y 730.";
      case "sin_sql":
        return "Falta aplicar la Fase 89 en Supabase (supabase/sql/fase89-planes-plazos.sql).";
      case "no_superadmin":
        return "Solo el superadmin puede cambiar el catálogo de plazos.";
      default:
        return "No pudimos actualizar el plazo. Probá de nuevo.";
    }
  };

  const alternarPlazo = async (plazo: PeriodoCatalogo) => {
    setAccionPlazo(plazo.dias);
    const resultado = await setPlazoActivo(plazo.dias, !plazo.activo);
    setAccionPlazo(null);

    if (!resultado.ok) {
      toast({
        title: "No pudimos cambiar el plazo",
        description: mensajeCatalogo(resultado.motivo),
        tone: "error",
      });
      return;
    }

    toast({
      title: plazo.activo ? "Plazo apagado" : "Plazo prendido",
      description: etiquetaDuracion(plazo.dias),
      tone: "success",
    });
    await cargar();
  };

  const quitarPlazo = async (plazo: PeriodoCatalogo) => {
    const confirmado = window.confirm(
      `¿Eliminar el plazo ${etiquetaDuracion(plazo.dias)}? Se borran sus precios de todos los planes.`,
    );
    if (!confirmado) return;

    setAccionPlazo(plazo.dias);
    const resultado = await eliminarPlazo(plazo.dias);
    setAccionPlazo(null);

    if (!resultado.ok) {
      toast({
        title: "No pudimos eliminar el plazo",
        description: mensajeCatalogo(resultado.motivo),
        tone: "error",
      });
      return;
    }

    toast({
      title: "Plazo eliminado",
      description: etiquetaDuracion(plazo.dias),
      tone: "success",
    });
    await cargar();
  };

  const confirmarEditarPlazo = async () => {
    if (!plazoEditando) return;
    const dias = Math.trunc(Number(plazoEditando.valor));
    if (!Number.isFinite(dias) || dias < 7 || dias > 730) {
      toast({
        title: "Días inválidos",
        description: "Usá una cantidad entre 7 y 730.",
        tone: "error",
      });
      return;
    }
    if (dias === plazoEditando.dias) {
      setPlazoEditando(null);
      return;
    }

    setAccionPlazo(plazoEditando.dias);
    const resultado = await editarPlazo(plazoEditando.dias, dias);
    setAccionPlazo(null);

    if (!resultado.ok) {
      toast({
        title: "No pudimos editar el plazo",
        description: mensajeCatalogo(resultado.motivo),
        tone: "error",
      });
      return;
    }

    setPlazoEditando(null);
    toast({
      title: "Plazo editado",
      description: etiquetaDuracion(dias),
      tone: "success",
    });
    await cargar();
  };

  const crearPlazo = async () => {
    const dias = Math.trunc(Number(nuevoDias));
    if (!Number.isFinite(dias) || dias < 7 || dias > 730) {
      toast({
        title: "Días inválidos",
        description: "Usá una cantidad entre 7 y 730.",
        tone: "error",
      });
      return;
    }

    setAccionPlazo(-1);
    const resultado = await agregarPlazo(dias);
    setAccionPlazo(null);

    if (!resultado.ok) {
      toast({
        title: "No pudimos agregar el plazo",
        description: mensajeCatalogo(resultado.motivo),
        tone: "error",
      });
      return;
    }

    setNuevoDias("");
    toast({
      title: "Plazo agregado",
      description: `${etiquetaDuracion(dias)} · activo`,
      tone: "success",
    });
    await cargar();
  };

  return (
    <Card>
      <div className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-h2 text-ink">
                Descuentos por plazo
              </h2>
              <Badge tone="outline">{planes.length} planes</Badge>
            </div>
            <p className="mt-0.5 max-w-2xl text-sm text-ink-2">
              El precio comercial es en <strong className="font-semibold text-ink">USD</strong>;
              el ARS se calcula con el dólar blue y es lo que ve la landing.
              Cambiá el % de cada plazo y el total se recalcula. Si ajustás un
              total a mano, queda marcado como manual hasta que lo recalcules.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <EstadoTasas cotizacion={cotizacion} />
            <div
              role="group"
              aria-label="Base de edición del precio"
              className="flex items-center gap-1 rounded-full border border-line p-0.5"
            >
              {(["usd", "ars"] as const).map((modo) => (
                <button
                  key={modo}
                  type="button"
                  aria-pressed={modoBase === modo}
                  onClick={() => cambiarModoBase(modo)}
                  className={cn(
                    "inline-flex min-h-[28px] items-center rounded-full px-2.5 text-[11px] font-semibold transition",
                    modoBase === modo
                      ? "bg-ink text-paper"
                      : "text-ink-2 hover:text-ink",
                  )}
                >
                  {modo === "usd" ? "Base USD" : "Base ARS"}
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void cargar()}
              loading={cargando}
              iconLeft={<RefreshCw className="h-4 w-4" />}
            >
              Recargar
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-line bg-surface-2/30 p-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Catálogo de plazos</p>
            <p className="mt-0.5 text-xs text-ink-3">
              Los plazos apagados no se muestran en la landing; los precios
              guardados quedan para cuando los vuelvas a prender.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                Nuevo plazo (días)
              </span>
              <Input
                type="number"
                min="7"
                max="730"
                step="1"
                inputMode="numeric"
                value={nuevoDias}
                onChange={(evento) => setNuevoDias(evento.target.value)}
                disabled={sinSql || accionPlazo !== null}
                placeholder="60"
                aria-label="Días del nuevo plazo"
                className="mt-1 h-10 w-28 font-mono"
              />
            </label>
            <Button
              size="sm"
              onClick={() => void crearPlazo()}
              loading={accionPlazo === -1}
              disabled={sinSql || accionPlazo !== null || !nuevoDias}
              iconLeft={<Plus className="h-4 w-4" />}
            >
              Agregar
            </Button>
          </div>
        </div>

        {modoBase === "usd" && !cotizacionLista && !cargandoCotizacion ? (
          <div className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            <p className="flex items-start gap-2">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-amber"
              />
              <span>
                No tenemos el dólar blue: los totales se muestran como
                referencia y no se puede guardar en USD. Actualizá la cotización
                o pasá a Base ARS.
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2 pl-6">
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

        {simulado && modoBase === "usd" ? (
          <div className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            <p className="flex items-start gap-2">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-amber"
              />
              <span>
                Hay un <strong className="font-semibold">blue simulado</strong>{" "}
                ({formatearMoneda(cotizacion.arsPorUsd, "ARS")}). No se puede
                guardar en USD con una simulación; quitala o pasá a Base ARS.
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2 pl-6">
              <Button variant="outline" size="sm" onClick={() => simular(null)}>
                Quitar simulación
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
          <p className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-ink-2">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-amber"
            />
            <span>
              Falta aplicar la Fase 81 (
              <code className="rounded bg-paper/60 px-1 text-xs">
                supabase/sql/fase81-descuentos-periodos.sql
              </code>
              ). Se muestra la matriz de respaldo en modo lectura.
            </span>
          </p>
        ) : null}

        {faltanPlazos ? (
          <p className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft/40 px-3 py-2 text-sm text-danger">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            <span>
              La base no devolvió el catálogo de plazos. Falta aplicar la Fase
              89 (
              <code className="rounded bg-paper/60 px-1 text-xs">
                supabase/sql/fase89-planes-plazos.sql
              </code>
              ) o el navegador quedó con datos viejos. El guardado queda
              bloqueado hasta recargar con la migración aplicada.
            </span>
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="space-y-4">
          {planes.map((plan) => {
            const editor = editores[plan.planId];
            if (!editor) return null;
            const esFallback = plan.planId.startsWith("fallback-");
            const bloqueado = sinSql || faltanPlazos || esFallback || cargando;
            const baseArs = Number(editor.base);
            const esPlanGratis =
              baseArs === 0 || plan.nombre.trim().toLowerCase() === "freemium";

            if (esPlanGratis) {
              return (
                <div
                  key={plan.planId}
                  className="rounded-lg border border-line bg-surface-2/30 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display text-h3 text-ink">
                      {plan.nombre}
                    </p>
                    <Badge tone="neutral">Plan gratuito</Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-2">
                    Freemium no tiene precio base ni períodos. Sus topes se
                    editan en la tarjeta Planes.
                  </p>
                </div>
              );
            }

            const equivalencias =
              Number.isFinite(baseArs) && baseArs > 0
                ? equivalenciasDeUsd(usdDesdeArs(baseArs, tasas), tasas)
                : null;
            const valorBase =
              modoBase === "usd"
                ? editor.baseUsd ?? textoUsd(editor.base, cotizacion.arsPorUsd)
                : editor.base;

            return (
              <div
                key={plan.planId}
                className="rounded-lg border border-line bg-surface-2/30 p-3"
              >
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-h3 text-ink">
                        {plan.nombre}
                      </p>
                      <Badge tone={plan.activo !== false ? "accent" : "outline"}>
                        {plan.activo !== false ? "Activo" : "Inactivo"}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setPlanAbierto((actual) =>
                            actual === plan.planId ? null : plan.planId,
                          )
                        }
                        aria-expanded={planAbierto === plan.planId}
                      >
                        {planAbierto === plan.planId ? "Ocultar" : "Editar"}
                      </Button>
                    </div>
                    <p className="text-xs text-ink-3">
                      Precio por negocio · 1 mes base = 30 días
                    </p>
                  </div>

                  <div className="w-full max-w-[240px]">
                    <label
                      htmlFor={`base-${plan.planId}`}
                      className="text-[11px] font-medium text-ink-2"
                    >
                      {modoBase === "usd"
                        ? "Base USD (referencia comercial)"
                        : "Base ARS (se guarda)"}
                    </label>
                    <Input
                      id={`base-${plan.planId}`}
                      type="number"
                      min="1"
                      step={modoBase === "usd" ? "0.01" : "1"}
                      inputMode={modoBase === "usd" ? "decimal" : "numeric"}
                      value={valorBase}
                      onChange={(evento) =>
                        modoBase === "usd"
                          ? cambiarBaseUsd(plan.planId, evento.target.value)
                          : cambiarBase(plan.planId, evento.target.value)
                      }
                      disabled={bloqueado || guardando !== null}
                      className="focus-ring mt-1 h-11 w-full rounded-md border border-line bg-surface px-3 text-body text-ink placeholder:text-ink-3"
                    />
                    {equivalencias ? (
                      <p className="mt-1 text-[10px] leading-snug text-ink-3">
                        ≈ {formatearMoneda(equivalencias.ARS, "ARS")} (blue)
                        {MONEDAS_TASAS.map(
                          (moneda) =>
                            ` · ${formatearMoneda(equivalencias[moneda], moneda)}`,
                        ).join("")}
                      </p>
                    ) : null}
                  </div>

                  <div className="w-full max-w-[190px]">
                    <label
                      htmlFor={`actualizado-${plan.planId}`}
                      className="text-[11px] font-medium text-ink-2"
                    >
                      Última actualización
                    </label>
                    <Input
                      id={`actualizado-${plan.planId}`}
                      type="text"
                      value={plan.actualizadoEn ? new Date(plan.actualizadoEn).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'}
                      disabled
                      className="mt-1 h-10 font-mono bg-surface-2/50 text-ink-3"
                    />
                  </div>
                </div>

                {planAbierto === plan.planId ? (
                <>
                <div className="mt-3 space-y-2">
                  {plazos.map((plazo) => {
                    const dias = plazo.dias;
                    const fila = editor.filas[String(dias)];
                    const precio = Number(fila?.precio);
                    const meses = mesesDeDuracion(dias);
                    const descuentoPct = Number(fila?.descuento);
                    return (
                      <div
                        key={dias}
                        className="grid gap-2 rounded-md border border-line bg-surface p-2 sm:grid-cols-[1.1fr_0.8fr_1fr_1fr_auto] sm:items-end"
                      >
                        <div className="bg-surface-2/50 rounded-md p-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                            Plazo
                          </p>
                          <p className="text-sm font-semibold text-ink">
                            {etiquetaDuracion(dias)}
                          </p>
                        </div>

                        <label className="block">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                            % Descuento
                          </span>
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            inputMode="decimal"
                            value={fila?.descuento ?? ""}
                            onChange={(evento) =>
                              cambiarDescuento(
                                plan.planId,
                                dias,
                                evento.target.value,
                              )
                            }
                            disabled={bloqueado || guardando !== null}
                            aria-label={`${plan.nombre}: descuento ${etiquetaDuracion(
                              dias,
                            )}`}
                            className="mt-1 h-10 font-mono"
                          />
                        </label>

                        <label className="block">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                            Total ARS (landing)
                          </span>
                          <Input
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            value={fila?.precio ?? ""}
                            onChange={(evento) =>
                              cambiarPrecio(
                                plan.planId,
                                dias,
                                evento.target.value,
                              )
                            }
                            disabled={bloqueado || guardando !== null}
                            aria-label={`${plan.nombre}: total ${etiquetaDuracion(
                              dias,
                            )}`}
                            className="mt-1 h-10 font-mono"
                          />
                          <span className="mt-0.5 block text-[10px] text-ink-3">
                            {Number.isFinite(precio) && precio > 0
                              ? cotizacionLista
                                ? `≈ ${formatearMoneda(
                                    usdDesdeArs(precio, tasas),
                                    "USD",
                                  )} al blue`
                                : "≈ USD s/ cotización"
                              : "—"}
                          </span>
                        </label>

                        <label className="block">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">
                            Equivalente/mes
                          </span>
                          <div className="mt-1 h-10 flex items-center font-mono text-sm tabular text-ink-2 bg-surface-2/50 rounded-md px-3">
                            {Number.isFinite(precio) && precio > 0
                              ? `${formatMoney(
                                  Math.round(precio / meses),
                                )}/mes`
                              : "—"}
                          </div>
                        </label>

                        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                          {plazo.activo ? null : (
                            <Badge tone="outline" className="text-[10px]">
                              Apagado
                            </Badge>
                          )}
                          {fila?.manual ? (
                            <>
                              <Badge tone="amber" className="text-[10px]">
                                Manual
                              </Badge>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  recalcularFila(plan.planId, dias)
                                }
                                disabled={bloqueado || guardando !== null}
                                iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
                                aria-label={`Recalcular ${plan.nombre} ${etiquetaDuracion(
                                  dias,
                                )}`}
                              >
                                Recalcular
                              </Button>
                            </>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setPlazoEditando({
                                dias,
                                valor: String(dias),
                              })
                            }
                            disabled={bloqueado || accionPlazo !== null}
                            iconLeft={<Pencil className="h-3.5 w-3.5" />}
                            aria-label={`Editar días del plazo ${etiquetaDuracion(
                              dias,
                            )}`}
                          >
                            Editar
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void alternarPlazo(plazo)}
                            loading={accionPlazo === dias}
                            disabled={
                              bloqueado ||
                              accionPlazo !== null ||
                              dias === 30
                            }
                            iconLeft={<Power className="h-3.5 w-3.5" />}
                          >
                            {plazo.activo ? "Apagar" : "Prender"}
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => void quitarPlazo(plazo)}
                            loading={accionPlazo === dias}
                            disabled={
                              bloqueado ||
                              accionPlazo !== null ||
                              dias === 30
                            }
                            iconLeft={<Trash2 className="h-3.5 w-3.5" />}
                            aria-label={`Eliminar plazo ${etiquetaDuracion(
                              dias,
                            )}`}
                          >
                            Eliminar
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 flex justify-end">
                  <Button
                    size="sm"
                    onClick={() => void guardar(plan)}
                    loading={guardando === plan.planId}
                    disabled={
                      bloqueado ||
                      guardando !== null ||
                      (modoBase === "usd" && (!cotizacionLista || simulado))
                    }
                    variant={guardadoExitoso === plan.planId ? "success" : "primary"}
                    className={cn(
                      guardadoExitoso === plan.planId
                        ? "bg-blue-600 text-white hover:bg-blue-700"
                        : "",
                    )}
                    iconLeft={
                      guardadoExitoso === plan.planId ? (
                        <>
                          <Check className="h-4 w-4" />
                          ✓ Guardado
                        </>
                      ) : (
                        <Save className="h-4 w-4" />
                      )
                    }
                  >
                    {guardando === plan.planId
                      ? "Guardando..."
                      : guardadoExitoso === plan.planId
                      ? "✓ Guardado"
                      : `Guardar ${plan.nombre}`}
                  </Button>
                </div>
                </>
                ) : null}
              </div>
            );
          })}
        </div>

        <p className="text-xs text-ink-2">
          La landing usa el total guardado; si una fila queda manual, se
          respeta ese importe. El equivalente mensual es solo informativo.
        </p>
      </div>

      {plazoEditando ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="plazo-editar-titulo"
            className="w-full max-w-sm rounded-lg border border-line bg-surface p-4 shadow-sheet"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="plazo-editar-titulo"
                  className="font-display text-h3 text-ink"
                >
                  Editar plazo
                </h3>
                <p className="mt-1 text-xs text-ink-3">
                  Actual: {etiquetaDuracion(plazoEditando.dias)}. Los días se
                  renombran en todos los planes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlazoEditando(null)}
                aria-label="Cerrar"
                className="focus-ring rounded-md p-1 text-ink-3 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <label
              htmlFor="plazo-dias-nuevo"
              className="mt-4 block text-[11px] font-medium text-ink-2"
            >
              Días
            </label>
            <Input
              id="plazo-dias-nuevo"
              type="number"
              min="7"
              max="730"
              step="1"
              inputMode="numeric"
              value={plazoEditando.valor}
              onChange={(evento) =>
                setPlazoEditando((actual) =>
                  actual ? { ...actual, valor: evento.target.value } : actual,
                )
              }
              className="mt-1 h-10 w-full font-mono"
            />

            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPlazoEditando(null)}
                disabled={accionPlazo !== null}
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={() => void confirmarEditarPlazo()}
                loading={accionPlazo !== null}
                disabled={accionPlazo !== null}
              >
                Guardar
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}