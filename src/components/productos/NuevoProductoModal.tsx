"use client";

import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { AlertTriangle, Camera, X } from "lucide-react";

import { useAcceso } from "@/components/auth/AccesoProvider";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Monograma } from "@/components/productos/Monograma";
import { construirCategorias } from "@/components/productos/categorias";
import {
  actualizarProductoLocal,
  crearProductoLocal,
  useProductos,
} from "@/hooks/useData";
import { CATEGORIAS_PRODUCTO } from "@/lib/constants";
import { ETIQUETAS_PRODUCTO, type EtiquetaProducto } from "@/lib/catalogo";
import { formatMoney } from "@/lib/format";
import { codigoEnUso, normalizarCodigo } from "@/lib/producto";
import { subirImagenProducto, eliminarImagenProductoAnterior } from "@/lib/storageProductos";
import type { Producto } from "@/types/models";

interface NuevoProductoModalProps {
  open: boolean;
  onClose: () => void;
  /** Si viene un producto, el formulario edita en vez de crear. */
  producto?: Producto | null;
  onSuccess?: (producto: Producto) => void;
}

const CATEGORIA_INICIAL = CATEGORIAS_PRODUCTO[0] ?? "Ropa";

/** Mismo tope que valida `subirImagenProducto`: 8 MB. */
const MAX_FOTO_BYTES = 8 * 1024 * 1024;

function numeroDe(valor: string): number {
  const limpio = valor.replace(",", ".");
  const numero = Number(limpio);
  return Number.isFinite(numero) ? numero : 0;
}

function mensajeDeError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Probá de nuevo en unos segundos.";
}

export function NuevoProductoModal({
  open,
  onClose,
  producto,
  onSuccess,
}: NuevoProductoModalProps) {
  const { toast } = useToast();
  const { negocioId, esAdmin } = useAcceso();
  const { productos } = useProductos();
  const archivoRef = useRef<HTMLInputElement>(null);
  const esEdicion = Boolean(producto);

  const [nombre, setNombre] = useState(producto?.nombre ?? "");
  const [codigo, setCodigo] = useState(producto?.codigo ?? "");
  const [categoria, setCategoria] = useState(producto?.categoria ?? CATEGORIA_INICIAL);
  const [descripcion, setDescripcion] = useState(producto?.descripcion ?? "");
  const [costo, setCosto] = useState(
    producto ? String(producto.precio_costo) : "",
  );
  const [precioVenta, setPrecioVenta] = useState(
    producto ? String(producto.precio_venta) : "",
  );
  const [stock, setStock] = useState(
    producto ? String(producto.stock_actual) : "1",
  );
  const [imagenUrl, setImagenUrl] = useState(producto?.imagen_url ?? "");
  const [variantesTexto, setVariantesTexto] = useState(
    (producto?.variantes ?? []).map((variante) => variante.color).join(", "),
  );
  const [etiquetas, setEtiquetas] = useState<EtiquetaProducto[]>(
    (producto?.etiquetas ?? []).filter((etiqueta): etiqueta is EtiquetaProducto =>
      (ETIQUETAS_PRODUCTO as readonly string[]).includes(etiqueta),
    ),
  );
  const [precioOferta, setPrecioOferta] = useState(
    producto?.precio_oferta != null ? String(producto.precio_oferta) : "",
  );
  // Fase 41: total del plan en cuotas. Vacío = sólo contado (null en la base).
  const [precioCuotas, setPrecioCuotas] = useState(
    producto?.precio_cuotas != null ? String(producto.precio_cuotas) : "",
  );
  const [guiaTalles, setGuiaTalles] = useState(producto?.guia_talles ?? "");
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const costoNumero = numeroDe(costo);
  const ventaNumero = numeroDe(precioVenta);
  const stockNumero = Math.floor(numeroDe(stock));
  // "0" o vacío = sin precio en cuotas (decisión E4). Se guarda null.
  const tieneCuotas = precioCuotas.trim() !== "" && numeroDe(precioCuotas) > 0;
  const cuotasNumero = numeroDe(precioCuotas);

  // Sugerencias del datalist: base fija + categorías que ya se usan + la del
  // producto que se está editando (aunque esté inactivo).
  const categorias = construirCategorias(CATEGORIAS_PRODUCTO, [
    ...productos.map((fila) => fila.categoria),
    producto?.categoria,
  ]);

  const margen =
    ventaNumero > 0
      ? Math.round(((ventaNumero - costoNumero) / ventaNumero) * 100)
      : 0;
  const ganancia = ventaNumero - costoNumero;
  // Fase 41: margen si cobra el plan en cuotas (mismo costo, otro precio).
  const margenCuotas =
    tieneCuotas && cuotasNumero > 0
      ? Math.round(((cuotasNumero - costoNumero) / cuotasNumero) * 100)
      : 0;
  // Avisos del bloque de costo: sólo existen para la dueña.
  const avisoCosto =
    esAdmin && costoNumero <= 0
      ? "Sin costo cargado: la ganancia del Balance va a quedar inflada."
      : esAdmin && ventaNumero > 0 && costoNumero >= ventaNumero
        ? "El costo es igual o mayor al precio de contado: no hay margen."
        : null;

  const ocupado = guardando || subiendoFoto;

  const cerrar = () => {
    if (ocupado) return;
    onClose();
  };

  const elegirFoto = () => {
    if (ocupado) return;
    archivoRef.current?.click();
  };

  const subirFoto = async (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0] ?? null;
    // Permite volver a elegir el mismo archivo si la primera subida falló.
    evento.target.value = "";
    if (!archivo) return;

    if (!archivo.type.startsWith("image/")) {
      toast({
        title: "Archivo no válido",
        description: "Elegí una imagen JPG, PNG o WebP.",
        tone: "error",
      });
      return;
    }
    if (archivo.size > MAX_FOTO_BYTES) {
      toast({
        title: "La foto es muy grande",
        description: "Usá una imagen de hasta 8 MB.",
        tone: "error",
      });
      return;
    }

    setSubiendoFoto(true);
    try {
      const resultado = await subirImagenProducto(archivo, negocioId);
      if (!resultado.ok || !resultado.url) {
        toast({
          title: "No pudimos subir la foto",
          description: resultado.error ?? "Probá de nuevo en unos segundos.",
          tone: "error",
        });
        return;
      }

      setImagenUrl(resultado.url);
      if (resultado.local) {
        toast({
          title: "Foto guardada localmente",
          description:
            "Se guardó localmente; se subirá cuando configures Supabase.",
          tone: "info",
        });
      } else {
        toast({
          title: "Foto subida",
          description: "Se va a ver en el catálogo público.",
          tone: "success",
        });
      }
    } catch (fallo) {
      toast({
        title: "No pudimos subir la foto",
        description: mensajeDeError(fallo),
        tone: "error",
      });
    } finally {
      setSubiendoFoto(false);
    }
  };

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (ocupado) return;

    if (nombre.trim().length < 2) {
      setError("Escribí el nombre del producto.");
      return;
    }
    if (ventaNumero <= 0) {
      setError("El precio de venta tiene que ser mayor a cero.");
      return;
    }
    if (esAdmin && costoNumero < 0) {
      setError("El costo no puede ser negativo.");
      return;
    }
    // Fase 41: precio en cuotas. "0" se interpreta como "sin cuotas" (E4).
    if (precioCuotas.trim() !== "") {
      const crudo = Number(precioCuotas.trim().replace(",", "."));
      if (!Number.isFinite(crudo)) {
        setError("El precio en cuotas tiene que ser un número (o dejalo vacío).");
        return;
      }
      if (cuotasNumero < 0) {
        setError("El precio en cuotas no puede ser negativo.");
        return;
      }
      if (tieneCuotas && ventaNumero > 0 && cuotasNumero < ventaNumero) {
        setError("El precio en cuotas no puede ser menor al precio de contado.");
        return;
      }
    }
    if (stockNumero < 0) {
      setError("El stock no puede ser negativo.");
      return;
    }

    const categoriaLimpia = categoria.trim();
    if (!categoriaLimpia) {
      setError("Elegí o escribí una categoría.");
      return;
    }

    const codigoNormalizado = normalizarCodigo(codigo);
    if (codigoEnUso(productos, codigoNormalizado, producto?.id)) {
      setError(
        `El código ${codigoNormalizado} ya lo usa otro producto.`,
      );
      return;
    }

    const ofertaNumero = numeroDe(precioOferta);
    if (
      etiquetas.includes("oferta") &&
      (!precioOferta.trim() || ofertaNumero <= 0 || ofertaNumero >= ventaNumero)
    ) {
      setError("Ingresá un precio de oferta mayor a 0 y menor al precio de venta.");
      return;
    }

    setError("");
    setGuardando(true);

    const existentesPorColor = new Map(
      (producto?.variantes ?? []).map((variante) => [
        variante.color.toLowerCase(),
        variante,
      ]),
    );
    const vistos = new Set<string>();
    const variantes = variantesTexto
      .split(",")
      .map((color) => color.trim())
      .filter((color) => {
        if (!color || color.length > 40) return false;
        const clave = color.toLowerCase();
        if (vistos.has(clave)) return false;
        vistos.add(clave);
        return true;
      })
      .slice(0, 12)
      .map((color) => ({
        color,
        imagen: existentesPorColor.get(color.toLowerCase())?.imagen ?? null,
      }));

    const datos = {
      nombre: nombre.trim(),
      categoria: categoriaLimpia,
      codigo: codigoNormalizado,
      descripcion: descripcion.trim() || null,
      variantes,
      etiquetas,
      precio_oferta: etiquetas.includes("oferta") ? ofertaNumero : null,
      guia_talles: guiaTalles.trim() || null,
      precio_costo: esAdmin
        ? costoNumero
        : (producto?.precio_costo ?? 0),
      precio_venta: ventaNumero,
      precio_cuotas: tieneCuotas ? cuotasNumero : null,
      stock_actual: stockNumero,
      imagen_url: imagenUrl.trim() || null,
    };

    try {
      const guardado = producto
        ? await actualizarProductoLocal(producto.id, datos)
        : await crearProductoLocal(datos);

      toast({
        title: esEdicion ? "Producto actualizado" : "Producto agregado",
        description: `${guardado.nombre} · ${formatMoney(guardado.precio_venta)}`,
        tone: "success",
      });

      if (
        producto?.imagen_url &&
        guardado.imagen_url &&
        guardado.imagen_url !== producto.imagen_url &&
        /^https?:\/\//i.test(guardado.imagen_url)
      ) {
        void eliminarImagenProductoAnterior(producto.imagen_url, negocioId);
      }

      onSuccess?.(guardado);
      onClose();
    } catch (fallo) {
      toast({
        title: "No pudimos guardar el producto",
        description: mensajeDeError(fallo),
        tone: "error",
      });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={cerrar}
      title={esEdicion ? "Editar producto" : "Nuevo producto"}
      description={
        esEdicion
          ? "Los cambios se aplican al catálogo y a las próximas ventas."
          : "Sumá lo que vendés para controlar stock y precios."
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={cerrar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="form-producto"
            loading={guardando}
            disabled={subiendoFoto}
          >
            {guardando
              ? "Guardando…"
              : subiendoFoto
                ? "Subiendo foto…"
                : esEdicion
                  ? "Guardar cambios"
                  : "Agregar al catálogo"}
          </Button>
        </div>
      }
    >
      <form id="form-producto" onSubmit={guardar} className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface-2/50 px-3 py-3">
          {imagenUrl ? (
            <img
              src={imagenUrl}
              alt={`Foto de ${nombre || "el producto"}`}
              className="h-14 w-14 shrink-0 rounded-md border border-line object-cover"
            />
          ) : (
            <Monograma nombre={nombre || "Nuevo producto"} size={56} />
          )}

          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-medium text-ink-2">Foto del producto</p>
            <p className="text-xs text-ink-3">
              Se muestra en el catálogo público y en las tarjetas. Si no subís
              una, mostramos las iniciales.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={elegirFoto}
              loading={subiendoFoto}
              disabled={guardando}
              iconLeft={<Camera className="h-4 w-4" />}
            >
              {imagenUrl ? "Cambiar foto" : "Subir foto"}
            </Button>
            {imagenUrl ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setImagenUrl("")}
                disabled={ocupado}
                aria-label="Quitar la foto del producto"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Button>
            ) : null}
            <input
              ref={archivoRef}
              type="file"
              accept="image/*"
              onChange={(evento) => void subirFoto(evento)}
              aria-label="Subir foto del producto"
              className="sr-only"
              tabIndex={-1}
            />
          </div>
        </div>

        <Field label="Nombre del producto" htmlFor="producto-nombre" required>
          <Input
            id="producto-nombre"
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
            placeholder="Ej. Vestido floreado talle M"
            autoComplete="off"
            required
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Código (SKU)"
            htmlFor="producto-codigo"
            hint="Opcional y único en tu negocio."
          >
            <Input
              id="producto-codigo"
              value={codigo}
              onChange={(evento) => setCodigo(evento.target.value)}
              placeholder="Ej. VES-001"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="font-mono uppercase"
            />
          </Field>

          <Field
            label="Categoría"
            htmlFor="producto-categoria"
            hint="Elegí una de la lista o escribí una nueva."
          >
            <Input
              id="producto-categoria"
              list="categorias-producto"
              value={categoria}
              onChange={(evento) => setCategoria(evento.target.value)}
              placeholder="Ej. Ropa"
              autoComplete="off"
            />
            <datalist id="categorias-producto">
              {categorias.map((opcion) => (
                <option key={opcion} value={opcion} />
              ))}
            </datalist>
          </Field>
        </div>

        <Field
          label="Descripción para el catálogo (opcional)"
          htmlFor="producto-descripcion"
          hint="Se muestra en la ficha pública del producto. Si la dejás vacía, el catálogo usa la categoría."
        >
          <Textarea
            id="producto-descripcion"
            value={descripcion}
            onChange={(evento) => setDescripcion(evento.target.value)}
            placeholder="Ej. Vestido largo de gasa, talle M, disponible en negro y rosa."
            rows={3}
          />
        </Field>

        <Field
          label="Colores disponibles (opcional)"
          htmlFor="producto-variantes"
          hint="Separá los colores con coma. Ej. Negro, Azul, Rojo. La clienta podrá elegirlos en la ficha pública."
        >
          <Input
            id="producto-variantes"
            value={variantesTexto}
            onChange={(evento) => setVariantesTexto(evento.target.value)}
            placeholder="Negro, Azul, Rojo"
            autoComplete="off"
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Precio de contado" htmlFor="producto-venta" required>
            <Input
              id="producto-venta"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={precioVenta}
              onChange={(evento) => setPrecioVenta(evento.target.value)}
              placeholder="0"
              required
            />
          </Field>

          <Field
            label="Precio en cuotas (opcional)"
            htmlFor="producto-cuotas"
            hint="Total que paga la clienta al financiar. Vacío = sólo contado."
          >
            <Input
              id="producto-cuotas"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={precioCuotas}
              onChange={(evento) => setPrecioCuotas(evento.target.value)}
              placeholder="0"
            />
          </Field>
        </div>

        {/* Bloque exclusivo de la dueña: alimenta el Balance. */}
        {esAdmin ? (
          <div className="space-y-3 rounded-lg border border-line bg-surface-2/40 p-3">
            <div>
              <p className="text-sm font-semibold text-ink">Precio de costo</p>
              <p className="mt-0.5 text-xs text-ink-3">
                Sólo lo ves vos. Con este dato el Balance calcula costo del
                stock y ganancia real.
              </p>
            </div>

            <Field
              label="Costo por unidad"
              htmlFor="producto-costo"
              hint="Dejalo en 0 si todavía no lo sabés."
            >
              <Input
                id="producto-costo"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={costo}
                onChange={(evento) => setCosto(evento.target.value)}
                placeholder="0"
              />
            </Field>

            {avisoCosto ? (
              <p className="rounded-md border border-amber/40 bg-amber-soft/50 px-3 py-2 text-xs text-ink">
                {avisoCosto}
              </p>
            ) : null}

            {ventaNumero > 0 ? (
              <p className="text-sm text-ink-2 tabular">
                Margen del{" "}
                <span className="font-semibold text-ink">{margen}%</span> ·{" "}
                {formatMoney(ganancia)} de ganancia por unidad
                {tieneCuotas ? (
                  <>
                    {" "}
                    · en cuotas{" "}
                    <span className="font-semibold text-ink">
                      {margenCuotas}%
                    </span>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-3 rounded-lg border border-line p-3">
          <div>
            <p className="text-sm font-semibold text-ink">Etiquetas comerciales</p>
            <p className="mt-0.5 text-xs text-ink-3">
              Se muestran como sellos sobre la foto del catálogo público.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["nuevo", "Nuevo"],
                ["oferta", "Oferta"],
                ["temporada", "Nueva Temporada"],
                ["mas_vendido", "El más vendido"],
              ] as const
            ).map(([valor, label]) => {
              const activa = etiquetas.includes(valor);
              return (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={activa}
                  onClick={() =>
                    setEtiquetas((actuales) =>
                      activa
                        ? actuales.filter((etiqueta) => etiqueta !== valor)
                        : [...actuales, valor],
                    )
                  }
                  className={
                    activa
                      ? "focus-ring rounded-full border border-accent bg-accent-soft px-3 py-2 text-sm font-semibold text-accent"
                      : "focus-ring rounded-full border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-2 hover:border-line-strong"
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
          {etiquetas.includes("oferta") ? (
            <Field label="Precio de oferta" htmlFor="producto-oferta" required>
              <Input
                id="producto-oferta"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={precioOferta}
                onChange={(evento) => setPrecioOferta(evento.target.value)}
                placeholder="0"
              />
            </Field>
          ) : null}
        </div>

        <Field
          label="Guía de talles (opcional)"
          htmlFor="producto-guia-talles"
          hint="Se muestra en la ficha pública. Ej. S: 80cm, M: 85cm, L: 90cm."
        >
          <Textarea
            id="producto-guia-talles"
            value={guiaTalles}
            onChange={(evento) => setGuiaTalles(evento.target.value)}
            placeholder="S: 80cm, M: 85cm, L: 90cm..."
            rows={3}
          />
        </Field>

        <Field label="Stock actual" htmlFor="producto-stock">
          <Input
            id="producto-stock"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={stock}
            onChange={(evento) => setStock(evento.target.value)}
          />
        </Field>

        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft/50 px-3 py-2 text-sm text-danger"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            {error}
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}
