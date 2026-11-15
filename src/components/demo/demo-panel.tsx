"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Banknote,
  BarChart3,
  CreditCard,
  PackageCheck,
  Search,
  ShoppingBag,
  Wallet,
  X,
} from "lucide-react";

import { ImagenConRespaldo } from "@/components/catalogo/imagen-con-respaldo";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import {
  DEMO_CAJA,
  DEMO_PRODUCTOS,
  DEMO_VENTAS,
  type DemoProducto,
} from "@/lib/demoData";
import { filtrarCatalogo, type ProductoCatalogo } from "@/lib/catalogo";
import { cn } from "@/lib/utils";

type Pestana = "catalogo" | "ventas" | "caja";

const PESTANAS: Array<{ id: Pestana; label: string; icono: typeof ShoppingBag }> = [
  { id: "catalogo", label: "Catálogo", icono: ShoppingBag },
  { id: "ventas", label: "Ventas", icono: PackageCheck },
  { id: "caja", label: "Caja", icono: Wallet },
];

function comoCatalogo(producto: DemoProducto): ProductoCatalogo {
  return {
    id: producto.id,
    nombre: producto.nombre,
    categoria: producto.categoria,
    codigo: producto.codigo,
    descripcion: null,
    precio_venta: producto.precio,
    stock_actual: producto.stock,
    imagen_url: producto.imagen,
  };
}

function TarjetaDemo({ producto }: { producto: DemoProducto }) {
  return (
    <article className="group overflow-hidden rounded-lg border border-line bg-surface transition duration-200 hover:-translate-y-0.5 hover:shadow-sm">
      <div className="relative aspect-[4/5] overflow-hidden bg-gradient-to-br from-accent-soft via-surface to-surface-2">
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_30%_20%,rgba(12,92,70,0.12),transparent_55%)]"
        />
        <ImagenConRespaldo
          src={producto.imagen}
          alt={producto.nombre}
          respaldo={producto.nombre.slice(0, 1)}
          className="relative h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]"
          respaldoClassName="relative flex h-full w-full items-center justify-center font-display text-4xl text-accent/30"
        />
        {producto.stock <= 2 ? (
          <span className="absolute left-2 top-2 rounded-full bg-paper/90 px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-ink shadow-sm">
            Últimas unidades
          </span>
        ) : null}
        <span className="absolute bottom-2 right-2 rounded-full bg-ink/75 px-2 py-1 text-[10px] font-medium text-paper backdrop-blur-sm">
          Solo lectura
        </span>
      </div>
      <div className="space-y-1.5 p-3">
        <p className="truncate text-[11px] uppercase tracking-wide text-ink-3">
          {producto.categoria}
        </p>
        <h3 className="line-clamp-1 font-medium text-sm text-ink">{producto.nombre}</h3>
        <p className="font-display text-lg text-ink">{formatMoney(producto.precio)}</p>
        <p className="font-mono text-[11px] text-ink-3">{producto.codigo}</p>
      </div>
    </article>
  );
}

export function DemoPanel() {
  const [pestana, setPestana] = useState<Pestana>("catalogo");
  const [categoria, setCategoria] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");

  const productos = useMemo(() => DEMO_PRODUCTOS.map(comoCatalogo), []);
  const categorias = useMemo(
    () => [...new Set(productos.map((producto) => producto.categoria))],
    [productos],
  );
  const filtrados = useMemo(
    () => filtrarCatalogo(productos, busqueda, categoria),
    [productos, busqueda, categoria],
  );

  return (
    <div className="rounded-xl border border-line bg-paper/80 shadow-sm">
      <div className="flex flex-col gap-4 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-ink-3">
            Couture Boutique · demo
          </p>
          <p className="mt-1 text-sm text-ink-2">
            Datos de ejemplo. No se guardan cambios ni se escribe en la base real.
          </p>
        </div>
        <a
          href="/registro"
          className={cn(buttonVariants({ variant: "primary", size: "sm" }), "gap-2")}
        >
          Quiero mi cuenta
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </a>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 sm:px-4" role="tablist" aria-label="Secciones de la demo">
        {PESTANAS.map(({ id, label, icono: Icono }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pestana === id}
            aria-controls={`demo-${id}`}
            onClick={() => setPestana(id)}
            className={cn(
              "focus-ring inline-flex min-h-[40px] items-center gap-2 rounded-full px-3 text-sm transition",
              pestana === id
                ? "bg-ink text-paper"
                : "text-ink-2 hover:bg-surface-2 hover:text-ink",
            )}
          >
            <Icono aria-hidden="true" className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="p-4 sm:p-6">
        {pestana === "catalogo" ? (
          <section id="demo-catalogo" role="tabpanel" aria-label="Catálogo de la demo">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
              <input
                type="search"
                value={busqueda}
                onChange={(evento) => setBusqueda(evento.target.value)}
                placeholder="Buscar por nombre, SKU o categoría"
                aria-label="Buscar en el catálogo de la demo"
                className="focus-ring min-h-[44px] w-full rounded-full border border-line bg-surface py-2.5 pl-10 pr-10 text-sm text-ink placeholder:text-ink-3"
              />
              {busqueda ? (
                <button
                  type="button"
                  onClick={() => setBusqueda("")}
                  aria-label="Limpiar búsqueda"
                  className="focus-ring absolute right-2 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCategoria(null)}
                className={cn(
                  "focus-ring min-h-[36px] shrink-0 rounded-full border px-3 text-xs transition",
                  categoria === null
                    ? "border-ink bg-ink text-paper"
                    : "border-line bg-surface text-ink-2 hover:border-ink-3",
                )}
              >
                Todas
              </button>
              {categorias.map((nombre) => (
                <button
                  key={nombre}
                  type="button"
                  onClick={() => setCategoria(nombre)}
                  className={cn(
                    "focus-ring min-h-[36px] shrink-0 rounded-full border px-3 text-xs transition",
                    categoria === nombre
                      ? "border-ink bg-ink text-paper"
                      : "border-line bg-surface text-ink-2 hover:border-ink-3",
                  )}
                >
                  {nombre}
                </button>
              ))}
            </div>

            <p className="mt-3 text-xs text-ink-3" aria-live="polite">
              {filtrados.length} de {productos.length} productos
            </p>

            <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4">
              {filtrados.map((producto) => (
                <TarjetaDemo
                  key={producto.id}
                  producto={DEMO_PRODUCTOS.find((item) => item.id === producto.id)!}
                />
              ))}
            </div>

            {filtrados.length === 0 ? (
              <p className="mt-6 rounded-md border border-line bg-surface px-4 py-6 text-center text-sm text-ink-2">
                No encontramos productos con esa búsqueda.
              </p>
            ) : null}
          </section>
        ) : null}

        {pestana === "ventas" ? (
          <section id="demo-ventas" role="tabpanel" aria-label="Ventas de la demo">
            <div className="mb-5 grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-line bg-surface p-3">
                <p className="text-[11px] uppercase tracking-wide text-ink-3">Ventas de hoy</p>
                <p className="mt-1 font-display text-xl text-ink">{formatMoney(DEMO_CAJA.ventasDelDia)}</p>
              </div>
              <div className="rounded-lg border border-line bg-surface p-3">
                <p className="text-[11px] uppercase tracking-wide text-ink-3">Operaciones</p>
                <p className="mt-1 font-display text-xl text-ink">{DEMO_VENTAS.length}</p>
              </div>
              <div className="rounded-lg border border-line bg-surface p-3">
                <p className="text-[11px] uppercase tracking-wide text-ink-3">Ticket promedio</p>
                <p className="mt-1 font-display text-xl text-ink">
                  {formatMoney(Math.round(DEMO_CAJA.ventasDelDia / 2))}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-surface-2 text-xs uppercase tracking-wide text-ink-3">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Venta</th>
                    <th className="px-3 py-2.5 font-medium">Cliente</th>
                    <th className="px-3 py-2.5 font-medium">Detalle</th>
                    <th className="px-3 py-2.5 font-medium">Medio</th>
                    <th className="px-3 py-2.5 text-right font-medium">Total</th>
                    <th className="px-3 py-2.5 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {DEMO_VENTAS.map((venta) => (
                    <tr key={venta.id} className="border-t border-line/70">
                      <td className="px-3 py-3">
                        <p className="font-medium text-ink">{venta.id}</p>
                        <p className="text-[11px] text-ink-3">{venta.fecha}</p>
                      </td>
                      <td className="px-3 py-3 text-ink-2">{venta.cliente}</td>
                      <td className="px-3 py-3 text-ink-2">{venta.detalle}</td>
                      <td className="px-3 py-3 text-ink-2">{venta.medio}</td>
                      <td className="px-3 py-3 text-right font-medium text-ink">{formatMoney(venta.total)}</td>
                      <td className="px-3 py-3">
                        <Badge tone={venta.estado === "Pagada" ? "accent" : "amber"}>{venta.estado}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-3">
              <ShoppingBag aria-hidden="true" className="h-3.5 w-3.5" />
              Ventas de ejemplo; acá no se puede cobrar ni editar.
            </p>
          </section>
        ) : null}

        {pestana === "caja" ? (
          <section id="demo-caja" role="tabpanel" aria-label="Caja de la demo">
            <div className="grid gap-4 md:grid-cols-[1.1fr_0.9fr]">
              <div className="rounded-xl bg-ink p-5 text-paper">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs uppercase tracking-[0.16em] text-paper/60">Cierre de caja</p>
                  <Badge tone="accent">Abierta</Badge>
                </div>
                <p className="mt-2 font-display text-4xl">{formatMoney(DEMO_CAJA.saldo)}</p>
                <p className="mt-1 text-sm text-paper/70">Saldo esperado · {DEMO_CAJA.cierre}</p>
                <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-paper/10 p-3">
                    <p className="flex items-center gap-1.5 text-xs text-paper/60"><Banknote className="h-3.5 w-3.5" /> Efectivo</p>
                    <p className="mt-1 font-medium">{formatMoney(DEMO_CAJA.efectivo)}</p>
                  </div>
                  <div className="rounded-lg bg-paper/10 p-3">
                    <p className="flex items-center gap-1.5 text-xs text-paper/60"><CreditCard className="h-3.5 w-3.5" /> Transferencias</p>
                    <p className="mt-1 font-medium">{formatMoney(DEMO_CAJA.transferencias)}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="rounded-lg border border-line bg-surface p-4">
                  <p className="text-xs uppercase tracking-wide text-ink-3">Ventas del día</p>
                  <p className="mt-1 font-display text-2xl text-ink">{formatMoney(DEMO_CAJA.ventasDelDia)}</p>
                </div>
                <div className="rounded-lg border border-line bg-surface p-4">
                  <p className="text-xs uppercase tracking-wide text-ink-3">Gastos</p>
                  <p className="mt-1 font-display text-2xl text-ink">−{formatMoney(DEMO_CAJA.gastos)}</p>
                </div>
                <div className="rounded-lg border border-line bg-surface p-4">
                  <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-ink-3"><BarChart3 className="h-3.5 w-3.5" /> Diferencia</p>
                  <p className="mt-1 font-display text-2xl text-ink">{formatMoney(DEMO_CAJA.saldo - (DEMO_CAJA.efectivo + DEMO_CAJA.transferencias))}</p>
                </div>
              </div>
            </div>
            <p className="mt-4 text-xs text-ink-3">
              Cifras de ejemplo para mostrar el cierre; en la app real se calculan con las ventas y pagos del día.
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
