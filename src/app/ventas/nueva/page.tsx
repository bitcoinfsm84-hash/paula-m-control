"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Users,
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { Avatar } from "@/components/ui/avatar";
import { Monograma } from "@/components/productos/Monograma";
import {
  crearVentaACreditoLocal,
  useClientes,
  useProductos,
} from "@/hooks/useData";
import { calcularPlanCuotas } from "@/lib/cuotasCalculator";
import { FRECUENCIAS } from "@/lib/constants";
import { formatDateShort, formatMoney, formatPhone } from "@/lib/format";
import type { FrecuenciaCuota, Producto } from "@/types/models";

interface ItemCarrito {
  productoId: string;
  nombre: string;
  precioUnitario: number;
  cantidad: number;
}

const PASOS = [
  { numero: 1, label: "Clienta" },
  { numero: 2, label: "Productos" },
  { numero: 3, label: "Plan" },
] as const;

const RECARGOS = [
  { value: "0", label: "Sin recargo" },
  { value: "10", label: "+10%" },
  { value: "15", label: "+15%" },
  { value: "20", label: "+20%" },
];

const FRECUENCIAS_PLAN = FRECUENCIAS.filter(
  (frecuencia) => frecuencia.value !== "personalizado",
).map((frecuencia) => ({
  value: frecuencia.value,
  label: frecuencia.label,
}));

const NOMBRE_FRECUENCIA: Record<string, string> = {
  diario: "diarias",
  semanal: "semanales",
  quincenal: "quincenales",
  mensual: "mensuales",
};

const MAX_CUOTAS = 48;

function mensajeDeError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return "Revisá que la clienta exista y que el stock siga disponible.";
}

export default function NuevaVentaPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { clientes, isLoading: cargandoClientes } = useClientes();
  const { productos, isLoading: cargandoProductos } = useProductos();

  const [paso, setPaso] = useState(1);
  const [clienteId, setClienteId] = useState("");
  const [buscarCliente, setBuscarCliente] = useState("");
  const [buscarProducto, setBuscarProducto] = useState("");
  const [items, setItems] = useState<ItemCarrito[]>([]);
  const [recargo, setRecargo] = useState(0);
  const [frecuencia, setFrecuencia] = useState<FrecuenciaCuota>("semanal");
  const [cantidadCuotas, setCantidadCuotas] = useState(4);
  const [saltarDomingos, setSaltarDomingos] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [fechaInicio] = useState(() => new Date());

  const cliente = useMemo(
    () => clientes.find((c) => c.id === clienteId),
    [clientes, clienteId],
  );

  const productoPorId = useMemo(
    () => new Map(productos.map((producto) => [producto.id, producto])),
    [productos],
  );

  const base = useMemo(
    () => items.reduce((total, item) => total + item.precioUnitario * item.cantidad, 0),
    [items],
  );

  const total = useMemo(
    () => (base <= 0 ? 0 : Math.round(base * (1 + recargo / 100))),
    [base, recargo],
  );

  const cuotas = useMemo(
    () =>
      calcularPlanCuotas({
        total,
        cantidadCuotas,
        frecuencia,
        saltarDomingos,
        fechaInicio,
      }),
    [total, cantidadCuotas, frecuencia, saltarDomingos, fechaInicio],
  );

  const clientesFiltrados = useMemo(() => {
    const termino = buscarCliente.trim().toLowerCase();
    if (!termino) return clientes;
    return clientes.filter(
      (c) =>
        c.nombre.toLowerCase().includes(termino) ||
        (c.telefono ?? "").toLowerCase().includes(termino),
    );
  }, [clientes, buscarCliente]);

  const productosFiltrados = useMemo(() => {
    const termino = buscarProducto.trim().toLowerCase();
    if (!termino) return productos;
    return productos.filter(
      (p) =>
        p.nombre.toLowerCase().includes(termino) ||
        p.categoria.toLowerCase().includes(termino),
    );
  }, [productos, buscarProducto]);

  const hayProblemaStock = items.some((item) => {
    const producto = productoPorId.get(item.productoId);
    return producto ? item.cantidad > producto.stock_actual : false;
  });

  const puedeContinuarPlan = items.length > 0 && !hayProblemaStock;
  const puedeConfirmar =
    Boolean(clienteId) && base > 0 && total > 0 && cuotas.length > 0 && !hayProblemaStock;

  const irAPaso = (destino: number) => {
    if (destino === 1) {
      setPaso(1);
      return;
    }
    if (destino === 2 && clienteId) {
      setPaso(2);
      return;
    }
    if (destino === 3 && puedeContinuarPlan) setPaso(3);
  };

  const agregarProducto = (producto: Producto) => {
    const stockDisponible = producto.stock_actual;

    setItems((previos) => {
      const existente = previos.find((item) => item.productoId === producto.id);

      if (existente) {
        if (existente.cantidad >= stockDisponible) return previos;
        return previos.map((item) =>
          item.productoId === producto.id
            ? { ...item, cantidad: item.cantidad + 1 }
            : item,
        );
      }

      return [
        ...previos,
        {
          productoId: producto.id,
          nombre: producto.nombre,
          precioUnitario: producto.precio_venta,
          cantidad: 1,
        },
      ];
    });
  };

  const cambiarCantidad = (productoId: string, delta: number) => {
    setItems((previos) =>
      previos.flatMap((item) => {
        if (item.productoId !== productoId) return [item];
        const producto = productoPorId.get(productoId);
        const maximo = producto ? producto.stock_actual : item.cantidad;
        const cantidad = Math.min(maximo, item.cantidad + delta);
        return cantidad <= 0 ? [] : [{ ...item, cantidad }];
      }),
    );
  };

  const quitarProducto = (productoId: string) => {
    setItems((previos) => previos.filter((item) => item.productoId !== productoId));
  };

  const confirmarVenta = async () => {
    if (!puedeConfirmar || enviando) return;

    setEnviando(true);
    try {
      const notas = items
        .map((item) => `${item.nombre} (${item.cantidad} unid)`)
        .join(", ");

      await crearVentaACreditoLocal({
        clienteId,
        items: items.map((item) => ({
          productoId: item.productoId,
          nombreProducto: item.nombre,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
        })),
        frecuencia,
        cuotas,
        recargoPct: recargo,
        notas,
      });

      toast({
        title: "Venta registrada",
        description: `${cliente?.nombre ?? "La clienta"} · ${formatMoney(total)} en ${cantidadCuotas} ${NOMBRE_FRECUENCIA[frecuencia] ?? "cuotas"}.`,
        tone: "success",
      });

      router.push("/ventas");
    } catch (error) {
      toast({
        title: "No pudimos registrar la venta",
        description: mensajeDeError(error),
        tone: "error",
      });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        backHref="/ventas"
        eyebrow="Ventas"
        title="Nueva venta"
        subtitle="Tres pasos: la clienta, lo que se lleva y cómo lo paga."
      />

      {/* Pasos */}
      <ol className="flex items-center gap-1 sm:gap-2" aria-label="Pasos de la venta">
        {PASOS.map((pasoActual, indice) => {
          const completado = paso > pasoActual.numero;
          const activo = paso === pasoActual.numero;
          const habilitado =
            pasoActual.numero === 1 ||
            (pasoActual.numero === 2 && Boolean(clienteId)) ||
            (pasoActual.numero === 3 && puedeContinuarPlan);

          return (
            <li key={pasoActual.numero} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                onClick={() => irAPaso(pasoActual.numero)}
                disabled={!habilitado}
                aria-current={activo ? "step" : undefined}
                className={`focus-ring flex min-h-[44px] flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors sm:flex-none ${
                  activo
                    ? "bg-surface"
                    : completado
                      ? "text-ink-2 hover:bg-surface/60"
                      : "text-ink-3"
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border text-sm font-semibold tabular ${
                    activo
                      ? "border-accent bg-accent-soft text-accent"
                      : completado
                        ? "border-accent bg-accent text-surface"
                        : "border-line bg-surface text-ink-3"
                  }`}
                >
                  {completado ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                  ) : (
                    pasoActual.numero
                  )}
                </span>
                <span className="text-sm font-semibold">{pasoActual.label}</span>
              </button>
              {indice < PASOS.length - 1 ? (
                <span className="hidden h-px flex-1 bg-line sm:block" aria-hidden="true" />
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="space-y-4">
          {/* PASO 1 — CLIENTA */}
          {paso === 1 ? (
            <Card>
              <div className="p-4 md:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-h2 text-ink">¿A quién le vendés?</h2>
                  <Badge tone="outline">
                    {cargandoClientes
                      ? "Cargando…"
                      : `${clientes.length} ${
                          clientes.length === 1 ? "clienta" : "clientas"
                        }`}
                  </Badge>
                </div>

                <Field label="Buscar clienta" htmlFor="buscar-clienta">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <Input
                      id="buscar-clienta"
                      value={buscarCliente}
                      onChange={(evento) => setBuscarCliente(evento.target.value)}
                      placeholder="Nombre o teléfono"
                      className="pl-9"
                      autoComplete="off"
                    />
                  </div>
                </Field>

                {cargandoClientes ? (
                  <ListSkeleton rows={4} />
                ) : clientes.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="Todavía no tenés clientas"
                    description="Registrá a la clienta para poder anotarle el crédito a su nombre."
                    action={
                      <Link
                        href="/clientes"
                        className={buttonVariants({ variant: "primary" })}
                      >
                        <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                        Ir a clientas
                      </Link>
                    }
                  />
                ) : clientesFiltrados.length === 0 ? (
                  <p className="rounded-md border border-line bg-surface-2/60 px-3 py-4 text-sm text-ink-2">
                    No encontramos clientas con “{buscarCliente}”.
                  </p>
                ) : (
                  <ul className="max-h-[24rem] overflow-y-auto rounded-md border border-line">
                    {clientesFiltrados.map((clienta) => {
                      const activa = clienta.id === clienteId;
                      return (
                        <li key={clienta.id} className="ledger-row">
                          <button
                            type="button"
                            onClick={() => setClienteId(clienta.id)}
                            aria-pressed={activa}
                            className={`flex min-h-[56px] w-full items-center gap-3 px-3 py-2.5 text-left transition-colors focus-ring ${
                              activa ? "bg-accent-soft/60" : "hover:bg-surface-2/60"
                            }`}
                          >
                            <Avatar name={clienta.nombre} size={36} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold text-ink">
                                {clienta.nombre}
                              </span>
                              <span className="block truncate text-sm text-ink-3 tabular">
                                {clienta.telefono
                                  ? formatPhone(clienta.telefono)
                                  : "Sin teléfono"}
                                {(clienta.total_deuda ?? 0) > 0
                                  ? ` · debe ${formatMoney(clienta.total_deuda ?? 0)}`
                                  : " · sin deuda"}
                              </span>
                            </span>
                            {activa ? (
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-accent text-surface">
                                <Check
                                  className="h-4 w-4"
                                  strokeWidth={2.5}
                                  aria-hidden="true"
                                />
                              </span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <p className="text-sm text-ink-3">
                  ¿Clienta nueva?{" "}
                  <Link
                    href="/clientes"
                    className="font-semibold text-accent underline-offset-4 hover:underline focus-ring"
                  >
                    Registrala en Clientas
                  </Link>{" "}
                  y volvé a empezar la venta.
                </p>
              </div>
            </Card>
          ) : null}

          {/* PASO 2 — PRODUCTOS */}
          {paso === 2 ? (
            <Card>
              <div className="p-4 md:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-h2 text-ink">¿Qué se lleva?</h2>
                  <Badge tone="outline">
                    {items.length === 0
                      ? "Vacío"
                      : `${items.length} en la venta`}
                  </Badge>
                </div>

                <Field label="Buscar producto" htmlFor="buscar-producto">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <Input
                      id="buscar-producto"
                      value={buscarProducto}
                      onChange={(evento) => setBuscarProducto(evento.target.value)}
                      placeholder="Nombre o categoría"
                      className="pl-9"
                      autoComplete="off"
                    />
                  </div>
                </Field>

                {cargandoProductos ? (
                  <ListSkeleton rows={4} />
                ) : productos.length === 0 ? (
                  <EmptyState
                    icon={ShoppingBag}
                    title="El catálogo está vacío"
                    description="Cargá al menos un producto para poder venderlo en cuotas."
                    action={
                      <Link
                        href="/productos"
                        className={buttonVariants({ variant: "primary" })}
                      >
                        <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                        Ir al catálogo
                      </Link>
                    }
                  />
                ) : productosFiltrados.length === 0 ? (
                  <p className="rounded-md border border-line bg-surface-2/60 px-3 py-4 text-sm text-ink-2">
                    No hay productos que coincidan con “{buscarProducto}”.
                  </p>
                ) : (
                  <ul className="max-h-[20rem] overflow-y-auto rounded-md border border-line">
                    {productosFiltrados.map((producto) => {
                      const enCarrito =
                        items.find((item) => item.productoId === producto.id)?.cantidad ?? 0;
                      const sinStock = producto.stock_actual <= 0;
                      const sinMasStock = enCarrito >= producto.stock_actual;

                      return (
                        <li key={producto.id} className="ledger-row">
                          <div className="flex items-center gap-3 px-3 py-2.5">
                            <Monograma nombre={producto.nombre} size={38} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-ink">
                                {producto.nombre}
                              </p>
                              <p className="truncate text-sm text-ink-3 tabular">
                                {formatMoney(producto.precio_venta)} ·{" "}
                                {sinStock
                                  ? "sin stock"
                                  : `${producto.stock_actual} en stock`}
                              </p>
                            </div>
                            {enCarrito > 0 ? (
                              <Badge tone="accent" className="shrink-0 tabular">
                                {enCarrito}
                              </Badge>
                            ) : null}
                            <Button
                              size="sm"
                              variant={enCarrito > 0 ? "outline" : "primary"}
                              onClick={() => agregarProducto(producto)}
                              disabled={sinStock || sinMasStock}
                              aria-label={
                                sinStock
                                  ? `${producto.nombre} sin stock`
                                  : sinMasStock
                                    ? `No queda más stock de ${producto.nombre}`
                                    : `Agregar ${producto.nombre}`
                              }
                              className="shrink-0 gap-1"
                            >
                              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                              Agregar
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="space-y-2">
                  <h3 className="eyebrow">En esta venta</h3>
                  {items.length === 0 ? (
                    <p className="rounded-md border border-dashed border-line px-3 py-4 text-sm text-ink-3">
                      Todavía no agregaste productos. Podés sumar varios y el plan se
                      arma con el total.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line rounded-md border border-line">
                      {items.map((item) => {
                        const producto = productoPorId.get(item.productoId);
                        const maximo = producto?.stock_actual ?? item.cantidad;
                        return (
                          <li
                            key={item.productoId}
                            className="flex flex-wrap items-center gap-3 px-3 py-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-ink">
                                {item.nombre}
                              </p>
                              <p className="text-sm text-ink-3 tabular">
                                {formatMoney(item.precioUnitario)} c/u
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              <Button
                                size="icon"
                                variant="outline"
                                onClick={() => cambiarCantidad(item.productoId, -1)}
                                aria-label={`Quitar una unidad de ${item.nombre}`}
                              >
                                <Minus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                              </Button>
                              <span className="w-8 text-center font-semibold text-ink tabular">
                                {item.cantidad}
                              </span>
                              <Button
                                size="icon"
                                variant="outline"
                                onClick={() => cambiarCantidad(item.productoId, 1)}
                                disabled={item.cantidad >= maximo}
                                aria-label={`Agregar una unidad de ${item.nombre}`}
                              >
                                <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                              </Button>
                            </div>
                            <span className="w-24 text-right font-semibold text-ink tabular">
                              {formatMoney(item.precioUnitario * item.cantidad)}
                            </span>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => quitarProducto(item.productoId)}
                              aria-label={`Quitar ${item.nombre} de la venta`}
                            >
                              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {hayProblemaStock ? (
                  <p className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-sm text-amber">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    Alguna cantidad supera el stock disponible. Ajustala antes de seguir.
                  </p>
                ) : null}
              </div>
            </Card>
          ) : null}

          {/* PASO 3 — PLAN */}
          {paso === 3 ? (
            <Card>
              <div className="p-4 md:p-5 space-y-5">
                <h2 className="text-h2 text-ink">¿Cómo lo va a pagar?</h2>

                <div className="space-y-2">
                  <p className="eyebrow">Recargo por crédito</p>
                  <Segmented
                    value={String(recargo)}
                    onChange={(valor) => setRecargo(Number(valor))}
                    options={RECARGOS}
                  />
                  <p className="text-sm text-ink-3 tabular">
                    {recargo === 0
                      ? "Al contado, sin recargo."
                      : `+${recargo}% sobre ${formatMoney(base)} = ${formatMoney(total)}`}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="eyebrow">Frecuencia de pago</p>
                  <Segmented
                    value={frecuencia}
                    onChange={(valor) => setFrecuencia(valor as FrecuenciaCuota)}
                    options={FRECUENCIAS_PLAN.map((opcion) => ({
                      value: opcion.value,
                      label: opcion.label,
                    }))}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-2/50 px-3 py-3">
                  <div>
                    <p className="font-semibold text-ink">Cantidad de cuotas</p>
                    <p className="text-sm text-ink-3 tabular">
                      {cuotas.length > 0
                        ? `Aproximado ${formatMoney(cuotas[0].monto)} por cuota`
                        : "Elegí el total primero"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => setCantidadCuotas((valor) => Math.max(1, valor - 1))}
                      disabled={cantidadCuotas <= 1}
                      aria-label="Quitar una cuota"
                    >
                      <Minus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    </Button>
                    <span className="w-10 text-center text-h2 text-ink tabular">
                      {cantidadCuotas}
                    </span>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() =>
                        setCantidadCuotas((valor) => Math.min(MAX_CUOTAS, valor + 1))
                      }
                      disabled={cantidadCuotas >= MAX_CUOTAS}
                      aria-label="Agregar una cuota"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">Saltar domingos</p>
                    <p className="text-sm text-ink-3">
                      Si una cuota cae domingo, vence el lunes.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={saltarDomingos}
                    aria-label="Saltar domingos"
                    onClick={() => setSaltarDomingos((valor) => !valor)}
                    className={`focus-ring relative h-7 w-12 shrink-0 rounded-full border transition-colors ${
                      saltarDomingos
                        ? "border-accent bg-accent"
                        : "border-line-strong bg-surface-2"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow-paper transition-all ${
                        saltarDomingos ? "left-[1.55rem]" : "left-0.5"
                      }`}
                    />
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="eyebrow">Cronograma previsto</p>
                    <p className="text-sm font-semibold text-ink tabular">
                      {cuotas.length} {NOMBRE_FRECUENCIA[frecuencia] ?? "cuotas"}
                    </p>
                  </div>
                  {cuotas.length === 0 ? (
                    <p className="rounded-md border border-dashed border-line px-3 py-4 text-sm text-ink-3">
                      Agregá productos para ver las fechas y los montos.
                    </p>
                  ) : (
                    <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-md border border-line">
                      {cuotas.map((cuota) => (
                        <li
                          key={cuota.numeroCuota}
                          className="flex items-center justify-between gap-3 px-3 py-2.5"
                        >
                          <span className="flex items-center gap-2 text-sm text-ink-2">
                            <span className="flex h-6 w-6 items-center justify-center rounded-sm border border-line text-micro font-semibold text-ink-3 tabular">
                              {cuota.numeroCuota}
                            </span>
                            <CalendarDays
                              className="h-4 w-4 text-ink-3"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            Vence {formatDateShort(cuota.fechaVencimiento)}
                          </span>
                          <span className="font-semibold text-ink tabular">
                            {formatMoney(cuota.monto)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Card>
          ) : null}

          {/* Navegación entre pasos */}
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="ghost"
              onClick={() => setPaso((valor) => Math.max(1, valor - 1))}
              disabled={paso === 1}
              className="gap-2"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Atrás
            </Button>

            {paso < 3 ? (
              <Button
                onClick={() => setPaso((valor) => valor + 1)}
                disabled={
                  paso === 1 ? !clienteId : paso === 2 ? !puedeContinuarPlan : true
                }
                className="gap-2"
              >
                Continuar
                <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => setPaso(1)}
                disabled={enviando}
                className="gap-2"
              >
                Volver al paso 1
              </Button>
            )}
          </div>
        </div>

        {/* Resumen pegajoso */}
        <aside className="space-y-3 lg:sticky lg:top-6">
          <Card>
            <div className="p-4 md:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-h2 text-ink">Resumen</h2>
                <Badge tone="outline">Paso {paso} de 3</Badge>
              </div>

              <div className="space-y-1">
                <p className="eyebrow">Clienta</p>
                {cliente ? (
                  <div className="flex items-center gap-2">
                    <Avatar name={cliente.nombre} size={28} />
                    <p className="font-semibold text-ink">{cliente.nombre}</p>
                  </div>
                ) : (
                  <p className="text-sm text-ink-3">Elegí una clienta en el paso 1.</p>
                )}
              </div>

              <div className="space-y-1">
                <p className="eyebrow">Productos</p>
                {items.length === 0 ? (
                  <p className="text-sm text-ink-3">Todavía no hay productos.</p>
                ) : (
                  <ul className="space-y-1">
                    {items.map((item) => (
                      <li
                        key={item.productoId}
                        className="flex items-baseline justify-between gap-2 text-sm"
                      >
                        <span className="min-w-0 truncate text-ink-2">
                          {item.cantidad} × {item.nombre}
                        </span>
                        <span className="shrink-0 text-ink tabular">
                          {formatMoney(item.precioUnitario * item.cantidad)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <hr className="rule" />

              <dl className="space-y-1.5 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-ink-3">Subtotal</dt>
                  <dd className="text-ink tabular">{formatMoney(base)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-ink-3">Recargo</dt>
                  <dd className="text-ink tabular">
                    {recargo > 0 ? `+${formatMoney(total - base)}` : "Sin recargo"}
                  </dd>
                </div>
              </dl>

              <div className="flex items-baseline justify-between gap-2 border-t border-line pt-3">
                <span className="text-sm font-semibold text-ink-2">Total</span>
                <span className="amount text-title text-ink">{formatMoney(total)}</span>
              </div>

              <p className="text-sm text-ink-3 tabular">
                {cuotas.length > 0
                  ? `${cantidadCuotas} cuotas ${NOMBRE_FRECUENCIA[frecuencia] ?? ""} · primera ${formatDateShort(cuotas[0].fechaVencimiento)}`
                  : "Sin cronograma todavía."}
              </p>

              {paso === 3 ? (
                <>
                  <Button
                    onClick={confirmarVenta}
                    disabled={!puedeConfirmar || enviando}
                    loading={enviando}
                    fullWidth
                    size="lg"
                  >
                    {enviando
                      ? "Registrando…"
                      : `Confirmar venta (${formatMoney(total)})`}
                  </Button>

                  <p className="text-center text-sm text-ink-3">
                    El stock se descuenta al confirmar.
                  </p>
                </>
              ) : (
                <p className="rounded-md border border-line bg-surface-2/50 px-3 py-2 text-center text-sm text-ink-3">
                  Vas a confirmar la venta en el paso 3.
                </p>
              )}

              {hayProblemaStock ? (
                <p className="text-center text-sm font-medium text-danger">
                  Revisá el stock: hay cantidades por encima de lo disponible.
                </p>
              ) : null}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
