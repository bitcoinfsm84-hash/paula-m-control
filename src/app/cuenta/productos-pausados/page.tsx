"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Layers, RotateCcw } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { pullDataFromSupabase } from "@/db/syncEngine";
import {
  consultarProductosPausados,
  mensajeErrorPausados,
  reactivarProductoPausado,
  type ResumenProductosPausados,
} from "@/lib/productosPausadosNube";
import { cn } from "@/lib/utils";

/**
 * Gestión de productos pausados al vencer la prueba Pro (Fase 115).
 *
 * El tope del plan se respeta en el servidor. Si el negocio ya tiene todos los
 * lugares ocupados, para reactivar un pausado hay que elegir cuál se pausa.
 * No se borra ningún producto ni se toca stock/ventas.
 */
export default function ProductosPausadosPage() {
  const { esAdmin, cargando: cargandoAcceso } = useAcceso();
  const { toast } = useToast();

  const [resumen, setResumen] = React.useState<ResumenProductosPausados | null>(
    null,
  );
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [seleccionado, setSeleccionado] = React.useState<string | null>(null);
  const [sustituto, setSustituto] = React.useState<string | null>(null);
  const [guardando, setGuardando] = React.useState(false);

  const cargar = React.useCallback(async () => {
    setCargando(true);
    setError(null);
    const resultado = await consultarProductosPausados();
    setCargando(false);
    if (!resultado.ok) {
      setResumen(null);
      setError(
        resultado.motivo === "no_admin"
          ? "Solo la dueña o un admin puede gestionar los productos pausados."
          : mensajeErrorPausados(resultado.motivo),
      );
      return;
    }
    setResumen(resultado);
    setSeleccionado((actual) =>
      actual && resultado.pausados.some((item) => item.id === actual)
        ? actual
        : null,
    );
    setSustituto(null);
  }, []);

  React.useEffect(() => {
    if (!esAdmin) return;
    void cargar();
  }, [cargar, esAdmin]);

  const necesitaSustituto =
    resumen !== null && resumen.totalActivos >= resumen.limite;
  const puedeActivar =
    seleccionado !== null && (!necesitaSustituto || sustituto !== null);

  async function activar() {
    if (!seleccionado || !puedeActivar) return;
    setGuardando(true);
    const resultado = await reactivarProductoPausado(
      seleccionado,
      necesitaSustituto ? sustituto : null,
    );
    setGuardando(false);

    if (!resultado.ok) {
      toast({
        title: "No pudimos activar el producto",
        description: mensajeErrorPausados(resultado.motivo),
        tone: "error",
      });
      return;
    }

    toast({
      title: "Producto activado",
      description: "El catálogo se actualizó y los productos conservan sus datos.",
      tone: "success",
    });

    // Refresca la libreta local para que /productos y el catálogo vean el cambio.
    await pullDataFromSupabase().catch(() => false);
    await cargar();
  }

  if (cargandoAcceso) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!esAdmin) {
    return (
      <div className="space-y-5">
        <PageHeader
          backHref="/cuenta"
          eyebrow="Cuenta"
          title="Productos pausados"
          subtitle="Esta sección la gestiona la dueña o un admin del negocio."
        />
        <Link
          href="/cuenta"
          className={cn(buttonVariants({ variant: "outline" }), "w-fit gap-2")}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a mi cuenta
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        backHref="/cuenta"
        eyebrow="Catálogo"
        title="Productos pausados"
        subtitle="Al vencer la prueba Pro, los productos por encima de 30 se pausan sin borrarse. Elegí cuáles 30 siguen activos y recuperá el resto cuando pases a Pro."
      />

      {cargando ? (
        <Card>
          <div className="space-y-3 p-4 md:p-5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        </Card>
      ) : error ? (
        <Card>
          <div className="space-y-3 p-4 md:p-5">
            <p className="text-sm font-semibold text-danger">{error}</p>
            <Button variant="outline" onClick={() => void cargar()}>
              Reintentar
            </Button>
          </div>
        </Card>
      ) : resumen ? (
        <>
          <Card>
            <div className="flex flex-wrap items-center gap-2 p-4 md:p-5">
              <Badge tone="accent">
                <Layers className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                {resumen.totalActivos} / {resumen.limite} activos
              </Badge>
              <Badge tone={resumen.totalPausados > 0 ? "amber" : "neutral"}>
                {resumen.totalPausados} pausados
              </Badge>
              <p className="ml-auto text-xs text-ink-3">
                El tope lo valida el servidor; no se borra ningún producto.
              </p>
            </div>
          </Card>

          {resumen.pausados.length === 0 ? (
            <EmptyState
              icon={Layers}
              title="No hay productos pausados"
              description="Todos tus productos entran en el límite actual del plan."
              action={
                <Link
                  href="/productos"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "gap-2",
                  )}
                >
                  Ir a mis productos
                </Link>
              }
            />
          ) : (
            <Card>
              <div className="space-y-4 p-4 md:p-5">
                <div>
                  <h2 className="text-h2 text-ink">Elegí el producto a activar</h2>
                  <p className="mt-1 text-sm text-ink-2">
                    {necesitaSustituto
                      ? "Ya tenés todos los lugares ocupados: elegí también cuál se pausa para hacerle lugar."
                      : "Tenés lugar disponible en tu plan. Al activarlo vuelve al catálogo público."}
                  </p>
                </div>

                <ul className="divide-y divide-line">
                  {resumen.pausados.map((producto) => {
                    const activo = seleccionado === producto.id;
                    return (
                      <li key={producto.id}>
                        <label
                          className={cn(
                            "flex cursor-pointer items-center gap-3 py-3",
                            activo ? "text-ink" : "text-ink-2",
                          )}
                        >
                          <input
                            type="radio"
                            name="producto-pausado"
                            value={producto.id}
                            checked={activo}
                            onChange={() => {
                              setSeleccionado(producto.id);
                              setSustituto(null);
                            }}
                            className="h-4 w-4 accent-[var(--accent)]"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              {producto.nombre}
                            </span>
                            <span className="block text-xs text-ink-3">
                              {producto.categoria ?? "Sin categoría"} · stock{" "}
                              {producto.stockActual}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>

                {necesitaSustituto ? (
                  <div className="space-y-2 rounded-md border border-line bg-surface-2/50 p-3">
                    <p className="text-sm font-semibold text-ink">
                      ¿Cuál pausamos para hacer lugar?
                    </p>
                    <p className="text-xs text-ink-3">
                      El producto elegido queda pausado y conserva todos sus datos.
                    </p>
                    <ul className="max-h-64 space-y-1 overflow-auto">
                      {resumen.activos.map((producto) => (
                        <li key={producto.id}>
                          <label className="flex cursor-pointer items-center gap-3 py-1.5 text-sm text-ink-2">
                            <input
                              type="radio"
                              name="producto-sustituto"
                              value={producto.id}
                              checked={sustituto === producto.id}
                              onChange={() => setSustituto(producto.id)}
                              className="h-4 w-4 accent-[var(--accent)]"
                            />
                            <span className="min-w-0 truncate">
                              {producto.nombre}
                              <span className="ml-1 text-xs text-ink-3">
                                {producto.categoria ?? ""}
                              </span>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <Button
                  variant="primary"
                  onClick={() => void activar()}
                  disabled={!puedeActivar}
                  loading={guardando}
                  iconLeft={<RotateCcw className="h-4 w-4" />}
                >
                  Activar producto
                </Button>
              </div>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}
