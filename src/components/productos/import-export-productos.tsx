"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import Papa from "papaparse";
import { FileDown, FileUp, LoaderCircle, Upload, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { pullDataFromSupabase } from "@/db/syncEngine";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { Producto } from "@/types/models";

const COLUMNAS = [
  "Nombre",
  "SKU",
  "Categoria",
  "Descripcion",
  "Precio_Venta",
  "Precio_Cuotas",
  "Precio_Costo",
  "Stock_Actual",
  "Imagen_URL",
] as const;

/**
 * Columnas que el archivo DEBE traer para importar.
 *
 * `Precio_Cuotas` (Fase 41) queda afuera a propósito: los CSV exportados antes
 * de esta fase tienen 8 columnas y tienen que seguir funcionando. Si la columna
 * está, se importa; si no, el producto queda sólo con precio de contado.
 */
const COLUMNAS_OBLIGATORIAS = COLUMNAS.filter(
  (columna) => columna !== "Precio_Cuotas",
);

interface FilaCsv {
  Nombre?: string;
  SKU?: string;
  Categoria?: string;
  Descripcion?: string;
  Precio_Venta?: string;
  Precio_Cuotas?: string;
  Precio_Costo?: string;
  Stock_Actual?: string;
  Imagen_URL?: string;
}

function celda(valor: unknown): string {
  const crudo = String(valor ?? "");
  const seguro = /^[=+\-@\t\r]/.test(crudo) ? `'${crudo}` : crudo;
  return `"${seguro.replace(/"/g, '""')}"`;
}

function numero(valor: unknown): number {
  const limpio = String(valor ?? "").trim().replace(",", ".");
  const n = Number(limpio);
  return Number.isFinite(n) ? n : NaN;
}

function descargarCsv(contenido: string, nombre: string): void {
  const blob = new Blob([`\uFEFF${contenido}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(url);
}

export function ImportExportProductos({
  productos,
  negocioId,
  userId,
  onImported,
  enMenu = false,
}: {
  productos: Producto[];
  negocioId: string | null;
  userId: string | null;
  onImported?: () => void;
  /** Cuando true, los botones se muestran como ítems de un menú. */
  enMenu?: boolean;
}) {
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [filas, setFilas] = useState<FilaCsv[]>([]);
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [importando, setImportando] = useState(false);

  const exportar = () => {
    const contenido = productos
      .map((producto) =>
        [
          celda(producto.nombre),
          celda(producto.codigo ?? ""),
          celda(producto.categoria ?? ""),
          celda(producto.descripcion ?? ""),
          celda(producto.precio_venta),
          celda(producto.precio_cuotas ?? ""),
          celda(producto.precio_costo),
          celda(producto.stock_actual),
          celda(producto.imagen_url ?? ""),
        ].join(","),
      )
      .join("\r\n");

    descargarCsv(
      [COLUMNAS.map(celda).join(","), contenido].join("\r\n"),
      `catalogo-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    toast({ title: "Catálogo exportado", tone: "success" });
  };

  const leerArchivo = (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0];
    if (!archivo) return;

    setError(null);
    setFilas([]);
    setNombreArchivo(archivo.name);

    Papa.parse<FilaCsv>(archivo, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.replace(/^\uFEFF/, "").trim(),
      complete: (resultado) => {
        if (resultado.errors.length > 0) {
          setError(resultado.errors[0].message);
          return;
        }
        const columnas = (resultado.meta.fields ?? []).map((campo) =>
          campo.replace(/^\uFEFF/, "").trim(),
        );
        const faltantes = COLUMNAS_OBLIGATORIAS.filter(
          (columna) => !columnas.includes(columna),
        );
        if (faltantes.length > 0) {
          setError(`Faltan columnas: ${faltantes.join(", ")}.`);
          return;
        }
        setFilas(resultado.data);
      },
      error: (fallo) => setError(fallo.message),
    });
  };

  const importar = async () => {
    if (!negocioId || !userId) {
      setError("No encontramos el negocio o la sesión activa.");
      return;
    }
    if (filas.length === 0) {
      setError("El archivo no tiene productos.");
      return;
    }

    const inserts: Array<Record<string, unknown>> = [];
    const codigos = new Set<string>();
    for (const [indice, fila] of filas.entries()) {
      const nombre = String(fila.Nombre ?? "").trim();
      if (!nombre) {
        setError(`Fila ${indice + 2}: falta el Nombre.`);
        return;
      }
      const codigo = String(fila.SKU ?? "").trim() || null;
      if (codigo && codigos.has(codigo.toLowerCase())) {
        setError(`Fila ${indice + 2}: el SKU ${codigo} está repetido en el archivo.`);
        return;
      }
      if (codigo) codigos.add(codigo.toLowerCase());

      const precioVenta = numero(fila.Precio_Venta);
      const precioCosto = numero(fila.Precio_Costo);
      const stock = Math.trunc(numero(fila.Stock_Actual));
      if (
        !Number.isFinite(precioVenta) ||
        precioVenta < 0 ||
        !Number.isFinite(precioCosto) ||
        precioCosto < 0 ||
        !Number.isFinite(stock) ||
        stock < 0
      ) {
        setError(`Fila ${indice + 2}: precios o stock inválidos.`);
        return;
      }

      // Fase 41: columna opcional. Vacío o 0 = sólo contado (null).
      const cuotasCrudo = String(fila.Precio_Cuotas ?? "").trim();
      let precioCuotas: number | null = null;
      if (cuotasCrudo !== "") {
        const valorCuotas = numero(cuotasCrudo);
        if (!Number.isFinite(valorCuotas) || valorCuotas < 0) {
          setError(
            `Fila ${indice + 2}: el precio en cuotas tiene que ser un número mayor o igual a 0.`,
          );
          return;
        }
        if (valorCuotas > 0) {
          if (valorCuotas < precioVenta) {
            setError(
              `Fila ${indice + 2}: el precio en cuotas no puede ser menor al de contado.`,
            );
            return;
          }
          precioCuotas = valorCuotas;
        }
      }

      inserts.push({
        id: crypto.randomUUID(),
        negocio_id: negocioId,
        user_id: userId,
        nombre,
        codigo,
        categoria: String(fila.Categoria ?? "").trim() || "General",
        descripcion: String(fila.Descripcion ?? "").trim() || null,
        precio_venta: precioVenta,
        precio_cuotas: precioCuotas,
        precio_costo: precioCosto,
        stock_actual: stock,
        imagen_url: String(fila.Imagen_URL ?? "").trim() || null,
        activo: true,
      });
    }

    const cliente = getSupabaseClient();
    if (!cliente) {
      setError("Supabase no está configurado.");
      return;
    }

    setImportando(true);
    const { error: insertError } = await cliente
      .from("productos")
      .insert(inserts);
    if (insertError) {
      setImportando(false);
      setError(insertError.message);
      return;
    }

    await pullDataFromSupabase();
    setImportando(false);
    setAbierto(false);
    setFilas([]);
    setNombreArchivo("");
    onImported?.();
    toast({
      title: `${inserts.length} productos importados`,
      description: "El catálogo local se actualizó desde Supabase.",
      tone: "success",
    });
  };

  const total = useMemo(() => filas.length, [filas]);

  return (
    <>
      <div className={enMenu ? "flex flex-col gap-1" : "flex flex-wrap gap-2"}>
        <Button
          variant={enMenu ? "ghost" : "outline"}
          onClick={exportar}
          className={enMenu ? "w-full justify-start gap-2" : "gap-2"}
        >
          <FileDown className="h-4 w-4" aria-hidden="true" />
          Exportar Catálogo
        </Button>
        <Button
          variant={enMenu ? "ghost" : "outline"}
          onClick={() => setAbierto(true)}
          className={enMenu ? "w-full justify-start gap-2" : "gap-2"}
        >
          <FileUp className="h-4 w-4" aria-hidden="true" />
          Importar Catálogo
        </Button>
      </div>

      <Sheet
        open={abierto}
        onClose={() => {
          setAbierto(false);
          setError(null);
        }}
        title="Importar Catálogo"
        description="Subí un CSV con las mismas columnas que exportaste."
      >
        <div className="space-y-4">
          <Card className="border-amber/30 bg-amber-soft/40 p-4">
            <p className="text-sm font-semibold text-ink">
              Imágenes enlazadas desde otras tiendas
            </p>
            <p className="mt-1 text-sm text-ink-2">
              Las imágenes por URL dependen del catálogo original. Si el dueño
              original borra la imagen, dejará de verse.
            </p>
          </Card>

          <input
            ref={input}
            type="file"
            accept=".csv,text/csv"
            onChange={leerArchivo}
            className="sr-only"
            aria-label="Elegir archivo CSV"
          />

          <button
            type="button"
            onClick={() => input.current?.click()}
            className="focus-ring flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-surface-2/40 px-4 py-8 text-center transition hover:bg-surface-2"
          >
            <Upload aria-hidden="true" className="h-7 w-7 text-ink-3" />
            <span className="mt-2 text-sm font-semibold text-ink">
              {nombreArchivo || "Elegir archivo CSV"}
            </span>
            <span className="mt-1 text-xs text-ink-2">
              {total > 0 ? `${total} filas detectadas` : "Formato .csv"}
            </span>
          </button>

          <p className="text-xs text-ink-3">
            Columnas: {COLUMNAS.join(", ")}.
          </p>

          {error ? (
            <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft/40 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void importar()}
              loading={importando}
              disabled={total === 0}
              iconLeft={
                importando ? (
                  <LoaderCircle className="h-4 w-4" />
                ) : (
                  <FileUp className="h-4 w-4" />
                )
              }
            >
              Importar {total > 0 ? `${total} productos` : ""}
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
