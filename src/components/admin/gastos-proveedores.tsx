"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Receipt, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import {
  actualizarGastoLocal,
  crearGastoLocal,
  eliminarGastoLocal,
  useGastos,
} from "@/hooks/useData";
import {
  CATEGORIAS_GASTO,
  MEDIOS_GASTO,
  filtrarGastos,
  gastosDelMes,
  normalizarProveedor,
  ordenarGastos,
  proveedoresSugeridos,
  sugerenciaProveedor,
  totalesGastos,
  totalesPorCategoria,
  totalesPorProveedor,
  type CriterioOrdenGastos,
} from "@/lib/gastos";
import { formatMoney, todayISO } from "@/lib/format";
import type { Gasto, GastoInput, MedioGasto } from "@/types/models";

/**
 * Proveedores y egresos (Fases 47 y 48).
 *
 * Es la pantalla donde la dueña registra lo que paga: proveedores, insumos,
 * compras y servicios. Vive dentro de `/admin` (ya protegido por rol) y la
 * RLS de `gastos` vuelve a exigir admin, así que no hay doble camino.
 *
 * Fase 48: autocompletado de proveedores ya usados, aviso de unificación de
 * variantes, resumen por proveedor y filtros/orden de la lista. El resumen y
 * las tarjetas siempre son del mes completo: filtrar no cambia los totales.
 */

const MES_ACTUAL = () => todayISO().slice(0, 7);

interface FormularioGasto {
  proveedor: string;
  categoria: string;
  monto: string;
  medio: MedioGasto;
  fecha: string;
  notas: string;
}

const FORM_VACIO = (): FormularioGasto => ({
  proveedor: "",
  categoria: "insumos",
  monto: "",
  medio: "efectivo",
  fecha: todayISO(),
  notas: "",
});

/** dd/mm a partir de YYYY-MM-DD (sin corrimientos de zona horaria). */
function fechaCorta(fecha: string): string {
  const [anio, mes, dia] = String(fecha ?? "").split("-");
  if (!anio || !mes || !dia) return fecha;
  return `${dia}/${mes}/${anio.slice(2)}`;
}

function etiquetaMedio(medio: MedioGasto): string {
  return MEDIOS_GASTO.find((opcion) => opcion.valor === medio)?.label ?? medio;
}

export function GastosProveedores() {
  const { toast } = useToast();
  const [mes, setMes] = useState(MES_ACTUAL);
  // Todo el historial: alimenta el autocompletado y el mes se filtra abajo.
  const { gastos, isLoading, error } = useGastos();

  const [texto, setTexto] = useState("");
  const [medio, setMedio] = useState<MedioGasto | "todos">("todos");
  const [categoria, setCategoria] = useState<string>("todas");
  const [orden, setOrden] = useState<CriterioOrdenGastos>("fecha");
  const [verTodosProveedores, setVerTodosProveedores] = useState(false);

  const [modalAbierto, setModalAbierto] = useState(false);
  const [enEdicion, setEnEdicion] = useState<Gasto | null>(null);
  const [form, setForm] = useState<FormularioGasto>(FORM_VACIO);
  const [guardando, setGuardando] = useState(false);
  const [aEliminar, setAEliminar] = useState<Gasto | null>(null);
  const [eliminando, setEliminando] = useState(false);

  const hoy = todayISO();
  const mesMaximo = useMemo(() => MES_ACTUAL(), []);

  const delMes = useMemo(() => gastosDelMes(gastos, mes), [gastos, mes]);
  const resumen = useMemo(() => totalesGastos(delMes), [delMes]);
  const porCategoria = useMemo(() => totalesPorCategoria(delMes), [delMes]);
  const porProveedor = useMemo(() => totalesPorProveedor(delMes), [delMes]);

  const categoriasDelMes = useMemo(() => {
    const vistas = new Map<string, string>();
    for (const gasto of delMes) {
      const limpia = normalizarProveedor(gasto.categoria);
      if (limpia) vistas.set(limpia.toLowerCase(), limpia);
    }
    return [...vistas.values()].sort((a, b) =>
      a.localeCompare(b, "es", { sensitivity: "base" }),
    );
  }, [delMes]);

  const sugerencias = useMemo(() => proveedoresSugeridos(gastos), [gastos]);
  const sugerencia = useMemo(
    () => sugerenciaProveedor(form.proveedor, gastos),
    [form.proveedor, gastos],
  );

  const hayFiltros =
    texto.trim() !== "" || medio !== "todos" || categoria !== "todas";

  const visibles = useMemo(
    () =>
      ordenarGastos(
        filtrarGastos(delMes, { texto, medio, categoria }),
        orden,
      ),
    [delMes, texto, medio, categoria, orden],
  );

  const limpiarFiltros = () => {
    setTexto("");
    setMedio("todos");
    setCategoria("todas");
    setOrden("fecha");
  };

  const abrirNuevo = () => {
    setEnEdicion(null);
    setForm({ ...FORM_VACIO(), fecha: hoy });
    setModalAbierto(true);
  };

  const abrirEdicion = (gasto: Gasto) => {
    setEnEdicion(gasto);
    setForm({
      proveedor: gasto.proveedor,
      categoria: gasto.categoria,
      monto: String(gasto.monto),
      medio: gasto.medio,
      fecha: gasto.fecha,
      notas: gasto.notas ?? "",
    });
    setModalAbierto(true);
  };

  const cerrarModal = () => {
    if (guardando) return;
    setModalAbierto(false);
    setEnEdicion(null);
  };

  const cambiar = (campo: keyof FormularioGasto, valor: string) => {
    setForm((actual) => ({ ...actual, [campo]: valor }));
  };

  const guardar = async () => {
    const monto = Number(form.monto.replace(",", "."));
    if (!normalizarProveedor(form.proveedor)) {
      toast({ title: "Falta el proveedor", tone: "error" });
      return;
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      toast({
        title: "Monto inválido",
        description: "El monto tiene que ser mayor a cero.",
        tone: "error",
      });
      return;
    }

    const datos: GastoInput = {
      proveedor: form.proveedor,
      categoria: form.categoria,
      monto,
      medio: form.medio,
      fecha: form.fecha,
      notas: form.notas,
    };

    setGuardando(true);
    try {
      if (enEdicion) {
        await actualizarGastoLocal(enEdicion.id, datos);
        toast({ title: "Pago actualizado", tone: "success" });
      } else {
        await crearGastoLocal(datos);
        toast({
          title: "Pago registrado",
          description: `${normalizarProveedor(form.proveedor)} · ${formatMoney(monto)}`,
          tone: "success",
        });
      }
      setModalAbierto(false);
      setEnEdicion(null);
    } catch (fallo) {
      toast({
        title: "No pudimos guardar el pago",
        description:
          fallo instanceof Error ? fallo.message : "Probá de nuevo en unos segundos.",
        tone: "error",
      });
    } finally {
      setGuardando(false);
    }
  };

  const confirmarEliminacion = async () => {
    if (!aEliminar) return;
    setEliminando(true);
    try {
      await eliminarGastoLocal(aEliminar.id);
      toast({
        title: "Pago anulado",
        description: "Deja de contar en los totales, pero queda en el historial.",
        tone: "success",
      });
      setAEliminar(null);
    } catch (fallo) {
      toast({
        title: "No pudimos anular el pago",
        description:
          fallo instanceof Error ? fallo.message : "Probá de nuevo en unos segundos.",
        tone: "error",
      });
    } finally {
      setEliminando(false);
    }
  };

  const otros = Math.max(0, resumen.total - resumen.efectivo - resumen.transferencia);
  const proveedoresVisibles = verTodosProveedores ? porProveedor : porProveedor.slice(0, 5);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-h3 text-ink">Proveedores y egresos</h2>
          <p className="mt-1 text-sm text-ink-2">
            Registrá lo que pagás a proveedores. El cierre de caja descuenta los
            pagos en efectivo del día.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <Field label="Mes" htmlFor="gastos-mes" className="w-[9.5rem]">
            <Input
              id="gastos-mes"
              type="month"
              value={mes}
              max={mesMaximo}
              onChange={(evento) => setMes(evento.target.value || mesMaximo)}
            />
          </Field>
          <Button onClick={abrirNuevo} className="gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Registrar pago
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <div className="p-4">
            <p className="text-xs uppercase tracking-wide text-ink-3">
              Total del mes
            </p>
            <p className="mt-1 font-display text-2xl tabular text-ink">
              {formatMoney(resumen.total)}
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {resumen.cantidad} pago{resumen.cantidad === 1 ? "" : "s"}
              {otros > 0 ? ` · otros ${formatMoney(otros)}` : ""}
            </p>
          </div>
        </Card>
        <Card>
          <div className="p-4">
            <p className="text-xs uppercase tracking-wide text-ink-3">Efectivo</p>
            <p className="mt-1 font-display text-2xl tabular text-ink">
              {formatMoney(resumen.efectivo)}
            </p>
            <p className="mt-1 text-xs text-ink-3">Sale de la caja del día</p>
          </div>
        </Card>
        <Card>
          <div className="p-4">
            <p className="text-xs uppercase tracking-wide text-ink-3">
              Transferencia
            </p>
            <p className="mt-1 font-display text-2xl tabular text-accent">
              {formatMoney(resumen.transferencia)}
            </p>
            <p className="mt-1 text-xs text-ink-3">No toca el efectivo</p>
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

      {porProveedor.length > 0 ? (
        <Card>
          <div className="p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">Por proveedor</p>
              {porProveedor.length > 5 ? (
                <button
                  type="button"
                  onClick={() => setVerTodosProveedores((valor) => !valor)}
                  className="focus-ring rounded-md px-2 py-1 text-xs font-semibold text-accent hover:underline"
                >
                  {verTodosProveedores
                    ? "Ver menos"
                    : `Ver todos (${porProveedor.length})`}
                </button>
              ) : null}
            </div>
            <ul className="mt-2 space-y-1.5">
              {proveedoresVisibles.map((fila) => (
                <li
                  key={fila.proveedor}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="min-w-0 truncate text-ink-2">
                    {fila.proveedor}
                    <span className="ml-1 text-xs text-ink-3">
                      ({fila.cantidad} · {fila.porcentaje}%)
                    </span>
                  </span>
                  <span className="tabular shrink-0 text-ink">
                    {formatMoney(fila.total)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Buscar proveedor" htmlFor="gastos-buscar" className="min-w-[12rem] flex-1">
              <Input
                id="gastos-buscar"
                type="search"
                value={texto}
                onChange={(evento) => setTexto(evento.target.value)}
                placeholder="Ej. textiles"
                maxLength={80}
              />
            </Field>
            <Field label="Medio" htmlFor="gastos-medio" className="w-[9rem]">
              <Select
                id="gastos-medio"
                value={medio}
                onChange={(evento) =>
                  setMedio(evento.target.value as MedioGasto | "todos")
                }
              >
                <option value="todos">Todos</option>
                {MEDIOS_GASTO.map((opcion) => (
                  <option key={opcion.valor} value={opcion.valor}>
                    {opcion.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Categoría" htmlFor="gastos-categoria-filtro" className="w-[10rem]">
              <Select
                id="gastos-categoria-filtro"
                value={categoria}
                onChange={(evento) => setCategoria(evento.target.value)}
              >
                <option value="todas">Todas</option>
                {categoriasDelMes.map((nombre) => (
                  <option key={nombre} value={nombre}>
                    {nombre}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Orden" htmlFor="gastos-orden" className="w-[10.5rem]">
              <Select
                id="gastos-orden"
                value={orden}
                onChange={(evento) =>
                  setOrden(evento.target.value as CriterioOrdenGastos)
                }
              >
                <option value="fecha">Fecha (más reciente)</option>
                <option value="monto">Monto (mayor)</option>
                <option value="proveedor">Proveedor (A-Z)</option>
              </Select>
            </Field>
            {hayFiltros ? (
              <Button variant="ghost" size="sm" onClick={limpiarFiltros}>
                Limpiar filtros
              </Button>
            ) : null}
          </div>

          {isLoading ? (
            <p className="text-sm text-ink-3">Cargando pagos…</p>
          ) : visibles.length === 0 ? (
            hayFiltros ? (
              <EmptyState
                icon={Receipt}
                title="Ningún pago coincide con esos filtros"
                description="Probá con otro proveedor o quitá los filtros."
              />
            ) : (
              <EmptyState
                icon={Receipt}
                title="Todavía no registraste pagos este mes"
                description="Cargá lo que le pagaste a proveedores para que el balance refleje la utilidad real."
              />
            )
          ) : (
            <ul className="space-y-2">
              {visibles.map((gasto) => (
                <li key={gasto.id}>
                  <Card>
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">
                          {gasto.proveedor}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                          <span className="tabular">{fechaCorta(gasto.fecha)}</span>
                          <Badge tone="neutral">{gasto.categoria}</Badge>
                          <span>{etiquetaMedio(gasto.medio)}</span>
                          {gasto.notas ? (
                            <span className="max-w-[16rem] truncate">{gasto.notas}</span>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <p className="tabular text-lg font-semibold text-ink">
                          {formatMoney(gasto.monto)}
                        </p>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => abrirEdicion(gasto)}
                          aria-label={`Editar pago a ${gasto.proveedor}`}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setAEliminar(gasto)}
                          aria-label={`Anular pago a ${gasto.proveedor}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {porCategoria.length > 1 ? (
        <Card>
          <div className="p-4">
            <p className="text-sm font-semibold text-ink">Por categoría</p>
            <ul className="mt-2 space-y-1.5">
              {porCategoria.map((fila) => (
                <li
                  key={fila.categoria}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-ink-2">
                    {fila.categoria}
                    <span className="ml-1 text-xs text-ink-3">
                      ({fila.cantidad})
                    </span>
                  </span>
                  <span className="tabular text-ink">{formatMoney(fila.total)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      ) : null}

      <Sheet
        open={modalAbierto}
        onClose={cerrarModal}
        title={enEdicion ? "Editar pago" : "Registrar pago a proveedor"}
        description="Queda asociado al mes y descuenta del balance."
      >
        <div className="space-y-4">
          <Field label="Proveedor" htmlFor="gasto-proveedor" required>
            <Input
              id="gasto-proveedor"
              list="gasto-proveedores"
              value={form.proveedor}
              onChange={(evento) => cambiar("proveedor", evento.target.value)}
              placeholder="Ej. Textiles Sur"
              maxLength={80}
              autoComplete="off"
            />
            <datalist id="gasto-proveedores">
              {sugerencias.map((proveedor) => (
                <option key={proveedor} value={proveedor} />
              ))}
            </datalist>
          </Field>

          {sugerencia ? (
            <p className="text-xs text-ink-2">
              Ya usaste{" "}
              <button
                type="button"
                onClick={() => cambiar("proveedor", sugerencia)}
                className="focus-ring rounded font-semibold text-accent hover:underline"
              >
                «{sugerencia}»
              </button>
              . ¿Unificamos el nombre?
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Monto ($)" htmlFor="gasto-monto" required>
              <Input
                id="gasto-monto"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={form.monto}
                onChange={(evento) => cambiar("monto", evento.target.value)}
                placeholder="0.00"
                className="tabular"
              />
            </Field>
            <Field label="Fecha" htmlFor="gasto-fecha" required>
              <Input
                id="gasto-fecha"
                type="date"
                value={form.fecha}
                max={hoy}
                onChange={(evento) => cambiar("fecha", evento.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Medio" htmlFor="gasto-medio">
              <Select
                id="gasto-medio"
                value={form.medio}
                onChange={(evento) =>
                  cambiar("medio", evento.target.value as MedioGasto)
                }
              >
                {MEDIOS_GASTO.map((opcion) => (
                  <option key={opcion.valor} value={opcion.valor}>
                    {opcion.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Categoría"
              htmlFor="gasto-categoria"
              hint="Podés escribir una nueva."
            >
              <Input
                id="gasto-categoria"
                list="gasto-categorias"
                value={form.categoria}
                onChange={(evento) => cambiar("categoria", evento.target.value)}
                maxLength={40}
                autoComplete="off"
              />
              <datalist id="gasto-categorias">
                {CATEGORIAS_GASTO.map((categoria) => (
                  <option key={categoria} value={categoria} />
                ))}
              </datalist>
            </Field>
          </div>

          <Field label="Notas" htmlFor="gasto-notas" hint="Opcional (máx. 500).">
            <Textarea
              id="gasto-notas"
              value={form.notas}
              onChange={(evento) => cambiar("notas", evento.target.value)}
              maxLength={500}
              placeholder="Ej. tela para la colección de verano"
            />
          </Field>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={cerrarModal} disabled={guardando}>
              Cancelar
            </Button>
            <Button onClick={() => void guardar()} loading={guardando}>
              {enEdicion ? "Guardar cambios" : "Registrar pago"}
            </Button>
          </div>
        </div>
      </Sheet>

      <ConfirmDialog
        open={Boolean(aEliminar)}
        title="¿Anular este pago?"
        description={
          aEliminar
            ? `${aEliminar.proveedor} · ${formatMoney(aEliminar.monto)} deja de contar en los totales. El registro queda en el historial.`
            : ""
        }
        confirmLabel="Anular pago"
        cancelLabel="Cancelar"
        tone="danger"
        loading={eliminando}
        onConfirm={() => void confirmarEliminacion()}
        onClose={() => {
          if (!eliminando) setAEliminar(null);
        }}
      />
    </div>
  );
}
