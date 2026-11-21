"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { useProductos } from "@/hooks/useData";
import { sincronizarAhora } from "@/db/syncEngine";
import { formatMoney } from "@/lib/format";
import { MAX_DESCUENTO_COMBO } from "@/lib/combos";
import { problemasProducto } from "@/lib/producto";
import { subirImagenProducto } from "@/lib/storageProductos";
import {
  guardarComboNube,
  verificarProductosNube,
  type ComboAdmin,
} from "@/lib/combosNube";

/**
 * Crear/editar un combo (Fase 58, admin y empleada).
 *
 * El combo es una oferta descriptiva con descuento manual; no toca stock,
 * contabilidad ni sync. Se guarda directo en Supabase.
 */
export function ComboModal({
  combo,
  negocioId,
  onClose,
  onGuardado,
}: {
  combo: ComboAdmin | null;
  negocioId: string;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const { toast } = useToast();
  const { productos } = useProductos();
  const disponible = useMemo(
    () => productos.filter((producto) => producto.activo),
    [productos],
  );

  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [imagenUrl, setImagenUrl] = useState("");
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const archivoRef = useRef<HTMLInputElement | null>(null);
  const [etiqueta, setEtiqueta] = useState("");
  const [descuento, setDescuento] = useState("10");
  // C2: un combo nuevo nace oculto (borrador) hasta que la dueña lo publique.
  const [activo, setActivo] = useState(false);
  const [items, setItems] = useState<Array<{ productoId: string; cantidad: number }>>([]);
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState("Todas");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setNombre(combo?.nombre ?? "");
    setDescripcion(combo?.descripcion ?? "");
    setImagenUrl(combo?.imagenUrl ?? "");
    setEtiqueta(combo?.etiqueta ?? "");
    setDescuento(String(combo?.descuentoPct ?? 10));
    setActivo(combo?.activo ?? false);
    setItems(
      combo?.items.map((item) => ({
        productoId: item.productoId,
        cantidad: item.cantidad,
      })) ?? [],
    );
    setBusqueda("");
    setCategoria("Todas");
    setError("");
    setGuardando(false);
  }, [combo]);

  const categorias = useMemo(() => {
    const set = new Set<string>();
    for (const producto of disponible) {
      if (producto.categoria?.trim()) set.add(producto.categoria.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b, "es"));
  }, [disponible]);

  const candidatos = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return disponible.filter((producto) => {
      if (items.some((item) => item.productoId === producto.id)) return false;
      if (categoria !== "Todas" && (producto.categoria ?? "").trim() !== categoria) {
        return false;
      }
      if (!texto) return true;
      return (
        producto.nombre.toLowerCase().includes(texto) ||
        (producto.codigo ?? "").toLowerCase().includes(texto)
      );
    });
  }, [disponible, items, busqueda, categoria]);

  const agregar = (productoId: string) => {
    setItems((actual) =>
      actual.some((item) => item.productoId === productoId)
        ? actual
        : [...actual, { productoId, cantidad: 1 }],
    );
  };

  const cambiarCantidad = (productoId: string, cantidad: number) => {
    setItems((actual) =>
      actual.map((item) =>
        item.productoId === productoId
          ? { ...item, cantidad: Math.min(99, Math.max(1, cantidad)) }
          : item,
      ),
    );
  };

  const quitar = (productoId: string) => {
    setItems((actual) => actual.filter((item) => item.productoId !== productoId));
  };

  const [verificando, setVerificando] = useState(false);
  const [bloqueos, setBloqueos] = useState<Array<{ productoId: string; motivo: string }>>([]);
  const [advertencias, setAdvertencias] = useState<Array<{ productoId: string; motivo: string }>>([]);

  const ETIQUETA_PROBLEMA: Record<string, string> = {
    falta_en_nube: "No está sincronizado en la nube",
    inactivo: "Dado de baja",
    oculto: "Oculto en el catálogo",
    sin_stock: "Sin stock",
  };

  const guardar = async (forzar = false) => {
    setError("");
    setBloqueos([]);
    setAdvertencias([]);

    if (!nombre.trim()) {
      setError("Poné el nombre del combo.");
      return;
    }
    if (items.length < 2) {
      setError("Un combo necesita al menos 2 productos.");
      return;
    }

    // 3.2: subir lo pendiente y verificar el estado real de los productos en
    // la nube antes de guardar (los combos viven solo en Supabase).
    setVerificando(true);
    try {
      await sincronizarAhora().catch(() => undefined);
    } finally {
      setVerificando(false);
    }

    const estados = await verificarProductosNube(
      items.map((item) => item.productoId),
    );

    const faltantes: Array<{ productoId: string; motivo: string }> = [];
    const noDisponibles: Array<{ productoId: string; motivo: string }> = [];

    for (const item of items) {
      const estado = estados.get(item.productoId);
      if (!estado?.existe) {
        faltantes.push({ productoId: item.productoId, motivo: "falta_en_nube" });
        continue;
      }
      if (!estado.activo) {
        noDisponibles.push({ productoId: item.productoId, motivo: "inactivo" });
      } else if (estado.oculto) {
        noDisponibles.push({ productoId: item.productoId, motivo: "oculto" });
      } else if (estado.stock <= 0) {
        noDisponibles.push({ productoId: item.productoId, motivo: "sin_stock" });
      }
    }

    if (faltantes.length > 0) {
      setBloqueos(faltantes);
      setError(
        "Hay productos que todavía no están en la nube. Sincronizá o corregilos antes de guardar.",
      );
      return;
    }

    const disponibles = items.length - noDisponibles.length;
    if (disponibles < 2) {
      setBloqueos(noDisponibles);
      setError(
        "El combo necesita al menos 2 productos disponibles (con stock, activos y visibles).",
      );
      return;
    }

    if (noDisponibles.length > 0 && !forzar) {
      setAdvertencias(noDisponibles);
      setError("");
      return;
    }

    setGuardando(true);
    const resultado = await guardarComboNube({
      id: combo?.id ?? null,
      negocioId,
      nombre,
      descripcion,
      imagenUrl,
      etiqueta,
      descuentoPct: Number(descuento) || 0,
      activo,
      items,
    });
    setGuardando(false);

    if (!resultado.ok) {
      setError(resultado.error ?? "No pudimos guardar el combo.");
      return;
    }

    toast({
      title: combo ? "Combo actualizado" : "Combo creado",
      description: `${nombre.trim()} · ${items.length} productos.`,
      tone: "success",
    });
    onGuardado();
    onClose();
  };

  const subirFoto = async (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0] ?? null;
    evento.target.value = "";
    if (!archivo) return;

    setSubiendoFoto(true);
    const resultado = await subirImagenProducto(archivo, negocioId);
    setSubiendoFoto(false);

    if (!resultado.ok) {
      toast({
        title: "No pudimos subir la foto",
        description: resultado.error,
        tone: "error",
      });
      return;
    }
    if (resultado.local) {
      toast({
        title: "Modo local",
        description:
          "Activá la nube (Supabase) para subir fotos de combos. Mientras tanto podés pegar una URL.",
        tone: "info",
      });
      return;
    }
    if (!resultado.url) {
      toast({
        title: "No pudimos subir la foto",
        description: "Probá de nuevo o pegá una URL.",
        tone: "error",
      });
      return;
    }

    setImagenUrl(resultado.url);
    toast({ title: "Foto subida", tone: "success" });
  };

  const nombreDe = (productoId: string) =>
    disponible.find((producto) => producto.id === productoId)?.nombre ?? "Producto";

  const precioDe = (productoId: string) =>
    disponible.find((producto) => producto.id === productoId)?.precio_venta ?? 0;

  return (
    <Sheet
      open
      onClose={onClose}
      title={combo ? "Editar combo" : "Nuevo combo"}
      description="Agrupá productos con un descuento manual. No cambia el stock."
    >
      <div className="space-y-4">
        <Field label="Nombre" htmlFor="combo-nombre">
          <Input
            id="combo-nombre"
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
            maxLength={120}
            placeholder="Ej. Combo Verano"
          />
        </Field>

        <Field label="Descripción (opcional)" htmlFor="combo-descripcion">
          <Input
            id="combo-descripcion"
            value={descripcion}
            onChange={(evento) => setDescripcion(evento.target.value)}
            maxLength={500}
            placeholder="Ej. Aritos + pulsera para regalar"
          />
        </Field>

        <div className="space-y-2">
          <Field label="Imagen del combo (opcional)" htmlFor="combo-imagen">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="combo-imagen"
                value={imagenUrl}
                onChange={(evento) => setImagenUrl(evento.target.value)}
                placeholder="https://…"
                inputMode="url"
                className="min-w-0 flex-1"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => archivoRef.current?.click()}
                disabled={subiendoFoto}
                className="shrink-0"
                iconLeft={<Camera className="h-4 w-4" aria-hidden="true" />}
              >
                {subiendoFoto ? "Subiendo…" : "Subir foto"}
              </Button>
            </div>
          </Field>
          <input
            ref={archivoRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(evento) => void subirFoto(evento)}
          />
          <p className="text-xs text-ink-3">
            Subí una foto desde el dispositivo o pegá una URL.
          </p>
          {imagenUrl ? (
            <div className="flex items-center gap-2">
              <img
                src={imagenUrl}
                alt="Vista previa de la imagen del combo"
                className="h-16 w-16 rounded-md border border-line object-cover"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setImagenUrl("")}
                iconLeft={<X className="h-4 w-4" aria-hidden="true" />}
              >
                Quitar foto
              </Button>
            </div>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Etiqueta (opcional)" htmlFor="combo-etiqueta">
            <Input
              id="combo-etiqueta"
              value={etiqueta}
              onChange={(evento) => setEtiqueta(evento.target.value)}
              maxLength={40}
              placeholder="Ej. Verano"
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={`Descuento (0–${MAX_DESCUENTO_COMBO}%)`}
            htmlFor="combo-descuento"
            hint="Se aplica sólo a los productos base del combo."
          >
            <Input
              id="combo-descuento"
              type="number"
              min="0"
              max={MAX_DESCUENTO_COMBO}
              step="1"
              inputMode="numeric"
              value={descuento}
              onChange={(evento) => setDescuento(evento.target.value)}
            />
          </Field>
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input
                type="checkbox"
                checked={activo}
                onChange={(evento) => setActivo(evento.target.checked)}
                className="h-4 w-4 rounded border-line-strong"
              />
              Visible en el catálogo
            </label>
            <p className="text-xs text-ink-3">
              Los combos nuevos se guardan ocultos. Publicalos con el ojo en la
              lista.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-ink-2">
            Productos base ({items.length})
          </p>
          {items.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-3 py-3 text-sm text-ink-3">
              Agregá al menos 2 productos.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {items.map((item) => (
                <li
                  key={item.productoId}
                  className="flex items-center justify-between gap-2 rounded-md border border-line px-2.5 py-2"
                >
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">
                    {nombreDe(item.productoId)}
                    <span className="ml-1.5 text-xs text-ink-3 tabular">
                      {formatMoney(precioDe(item.productoId))}
                    </span>
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => cambiarCantidad(item.productoId, item.cantidad - 1)}
                      disabled={item.cantidad <= 1}
                      aria-label={`Quitar una unidad de ${nombreDe(item.productoId)}`}
                    >
                      <Minus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    </Button>
                    <span className="tabular w-8 text-center text-sm font-semibold">
                      {item.cantidad}
                    </span>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => cambiarCantidad(item.productoId, item.cantidad + 1)}
                      aria-label={`Agregar una unidad de ${nombreDe(item.productoId)}`}
                    >
                      <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => quitar(item.productoId)}
                      aria-label={`Quitar ${nombreDe(item.productoId)} del combo`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-ink-2">Agregar producto</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                aria-hidden="true"
              />
              <Input
                value={busqueda}
                onChange={(evento) => setBusqueda(evento.target.value)}
                placeholder="Buscar por nombre o SKU"
                className="pl-9"
                aria-label="Buscar producto para el combo"
              />
            </div>
            <select
              value={categoria}
              onChange={(evento) => setCategoria(evento.target.value)}
              aria-label="Filtrar por categoría"
              className="focus-ring h-11 rounded-md border border-line bg-surface px-3 text-sm text-ink sm:w-44"
            >
              <option value="Todas">Todas</option>
              {categorias.map((fila) => (
                <option key={fila} value={fila}>
                  {fila}
                </option>
              ))}
            </select>
          </div>

          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {candidatos.length === 0 ? (
              <li className="px-2 py-3 text-sm text-ink-3">
                No hay productos para agregar con ese filtro.
              </li>
            ) : (
              candidatos.slice(0, 30).map((producto) => {
                const problemas = problemasProducto(producto);
                return (
                  <li
                    key={producto.id}
                    className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-surface-2"
                  >
                    <span className="min-w-0 flex-1 text-sm text-ink">
                      <span className="block truncate">
                        {producto.nombre}
                        <span className="ml-1.5 text-xs text-ink-3 tabular">
                          {formatMoney(producto.precio_venta)}
                        </span>
                      </span>
                      {problemas.length > 0 ? (
                        <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] font-medium text-amber">
                          <AlertTriangle
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          {problemas.map((problema) => problema.etiqueta).join(" · ")}
                          <Link
                            href={`/productos?editar=${encodeURIComponent(producto.id)}`}
                            className="underline"
                          >
                            Corregir
                          </Link>
                        </span>
                      ) : null}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => agregar(producto.id)}
                      iconLeft={<Plus className="h-4 w-4" aria-hidden="true" />}
                    >
                      Agregar
                    </Button>
                  </li>
                );
              })
            )}
          </ul>
        </div>

        {bloqueos.length > 0 || advertencias.length > 0 ? (
          <div className="space-y-2 rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <AlertTriangle className="h-4 w-4 text-amber" aria-hidden="true" />
              Revisá estos productos antes de publicar
            </p>
            <ul className="space-y-1.5">
              {(bloqueos.length > 0 ? bloqueos : advertencias).map((fila) => (
                <li
                  key={fila.productoId}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate text-ink">
                    {nombreDe(fila.productoId)}
                    <span className="text-ink-2">
                      {" "}
                      · {ETIQUETA_PROBLEMA[fila.motivo] ?? fila.motivo}
                    </span>
                  </span>
                  <span className="flex items-center gap-1">
                    <Link
                      href={`/productos?editar=${encodeURIComponent(fila.productoId)}`}
                      className="focus-ring rounded-md px-2 py-1 text-xs font-semibold text-accent hover:underline"
                    >
                      Corregir
                    </Link>
                    <button
                      type="button"
                      onClick={() => quitar(fila.productoId)}
                      className="focus-ring rounded-md px-2 py-1 text-xs font-semibold text-danger hover:underline"
                    >
                      Quitar del combo
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void guardar()}
                disabled={verificando || guardando}
                iconLeft={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
              >
                Sincronizar de nuevo
              </Button>
              {advertencias.length > 0 && bloqueos.length === 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => void guardar(true)}
                  disabled={verificando || guardando}
                >
                  Guardar igual
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            type="button"
            variant="primary"
            onClick={() => void guardar()}
            disabled={guardando || verificando}
          >
            {verificando ? "Verificando productos…" : guardando ? "Guardando…" : "Guardar combo"}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
