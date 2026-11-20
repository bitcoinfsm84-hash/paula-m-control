"use client";

import { useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import Papa from "papaparse";
import { FileDown, FileUp, LoaderCircle, Upload } from "lucide-react";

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
  "Cantidad_Cuotas",
  "Valor_Cuota",
  "Precio_Costo",
  "Stock_Actual",
  "Imagen_URL",
] as const;

/**
 * Columnas que el archivo DEBE traer para importar.
 *
 * Las columnas del plan de cuotas (Fases 41/42) quedan afuera a propósito: los
 * archivos exportados antes de esas fases no las tienen y tienen que seguir
 * funcionando. Si están, se importan; si no, el producto queda sólo al contado.
 */
const COLUMNAS_OPCIONALES_CUOTAS = [
  "Precio_Cuotas",
  "Cantidad_Cuotas",
  "Valor_Cuota",
] as const;

const COLUMNAS_OBLIGATORIAS = COLUMNAS.filter(
  (columna) =>
    !(COLUMNAS_OPCIONALES_CUOTAS as readonly string[]).includes(columna),
);

/**
 * Acepta Excel moderno, Excel 97-2003 y CSV.
 *
 * En móvil el MIME que entrega el proveedor de archivos no es confiable
 * (Drive/Descargas/WhatsApp suelen devolver `text/plain` u
 * `application/octet-stream`), por eso se declaran extensiones + los MIME
 * habituales. La validación real se hace por extensión y por parseo.
 */
const ACEPTA_ARCHIVOS = [
  ".csv",
  ".xlsx",
  ".xls",
  "text/csv",
  "text/plain",
  "application/csv",
  "text/comma-separated-values",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
].join(",");

const EXTENSIONES = new Set(["csv", "xlsx", "xls"]);
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_MB = Math.round(MAX_BYTES / (1024 * 1024));
const MAX_FILAS = 5000;

interface FilaCsv {
  Nombre?: string;
  SKU?: string;
  Categoria?: string;
  Descripcion?: string;
  Precio_Venta?: string;
  Precio_Cuotas?: string;
  Cantidad_Cuotas?: string;
  Valor_Cuota?: string;
  Precio_Costo?: string;
  Stock_Actual?: string;
  Imagen_URL?: string;
}

interface ArchivoImportado {
  filas: FilaCsv[];
  columnas: string[];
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

/** Extensión en minúsculas, sin depender del MIME que informa el móvil. */
function extensionDe(nombre: string): string {
  const partes = String(nombre ?? "").toLowerCase().trim().split(".");
  return partes.length > 1 ? partes[partes.length - 1] : "";
}

function normalizarEncabezado(valor: unknown): string {
  return String(valor ?? "")
    .replace(/^\uFEFF/, "")
    .trim();
}

/**
 * Convierte una matriz (primera fila = encabezados) en filas tipadas.
 * Ignora filas vacías, recorta BOM/espacios de los encabezados y rechaza
 * encabezados repetidos para no pisar columnas silenciosamente.
 */
function filasDesdeMatriz(matriz: readonly unknown[][]): ArchivoImportado {
  const [encabezadoCrudo, ...resto] = matriz;
  if (!encabezadoCrudo) return { filas: [], columnas: [] };
  if (matriz.length > MAX_FILAS + 1) {
    throw new Error(`El archivo supera el máximo de ${MAX_FILAS} filas.`);
  }

  const columnas = encabezadoCrudo.map(normalizarEncabezado);
  const vistos = new Set<string>();
  const repetidas = new Set<string>();
  for (const columna of columnas) {
    if (!columna) continue;
    if (vistos.has(columna)) repetidas.add(columna);
    vistos.add(columna);
  }
  if (repetidas.size > 0) {
    throw new Error(`El archivo tiene columnas repetidas: ${[...repetidas].join(", ")}.`);
  }

  const filas: FilaCsv[] = [];
  for (const fila of resto) {
    if (!fila || fila.every((celda) => String(celda ?? "").trim() === "")) continue;

    const objeto: Record<string, string> = {};
    columnas.forEach((columna, indice) => {
      if (!columna) return;
      objeto[columna] = String(fila[indice] ?? "");
    });
    filas.push(objeto as FilaCsv);
  }

  return { filas, columnas };
}

function leerCsv(archivo: File): Promise<ArchivoImportado> {
  return new Promise((resolve, reject) => {
    Papa.parse<string[]>(archivo, {
      header: false,
      skipEmptyLines: "greedy",
      complete: (resultado) => {
        if (resultado.errors.length > 0) {
          reject(new Error(resultado.errors[0].message));
          return;
        }
        try {
          resolve(filasDesdeMatriz(resultado.data));
        } catch (fallo) {
          reject(fallo instanceof Error ? fallo : new Error("No pudimos leer el CSV."));
        }
      },
      error: (fallo) => reject(new Error(fallo.message)),
    });
  });
}

async function leerExcel(archivo: File): Promise<ArchivoImportado> {
  // Import dinámico: SheetJS sólo se descarga cuando el usuario elige Excel.
  const XLSX = await import("xlsx").catch(() => {
    throw new Error(
      "No pudimos cargar el lector de Excel. Revisá tu conexión e intentá de nuevo.",
    );
  });
  const buffer = await archivo.arrayBuffer();
  const libro = (() => {
    try {
      return XLSX.read(buffer, {
        type: "array",
        cellFormula: false,
        cellHTML: false,
        cellStyles: false,
        bookVBA: false,
      });
    } catch {
      throw new Error(
        "No pudimos leer el Excel. Verificá que no esté dañado ni protegido con contraseña.",
      );
    }
  })();

  const nombreHoja = libro.SheetNames[0];
  const hoja = nombreHoja ? libro.Sheets[nombreHoja] : undefined;
  if (!hoja) throw new Error("El archivo Excel no tiene hojas para importar.");

  // `raw: true` conserva los números de Excel como números (sin separadores
  // de miles del formato de celda, que romperían la validación de precios).
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(hoja, {
    header: 1,
    defval: "",
    raw: true,
    blankrows: false,
  });

  return filasDesdeMatriz(matriz);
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
  esAdmin = false,
}: {
  productos: Producto[];
  negocioId: string | null;
  userId: string | null;
  onImported?: () => void;
  /** Cuando true, los botones se muestran como ítems de un menú. */
  enMenu?: boolean;
  /**
   * La importación completa (incluido Precio_Costo) es exclusiva de la dueña.
   * La página ya la oculta para otros roles; este flag es defensa en profundidad.
   */
  esAdmin?: boolean;
}) {
  const { toast } = useToast();
  const inputId = useId();
  const lecturaId = useRef(0);
  const [abierto, setAbierto] = useState(false);
  const [filas, setFilas] = useState<FilaCsv[]>([]);
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [importando, setImportando] = useState(false);

  const cerrarImportacion = () => {
    // Invalida cualquier lectura en vuelo para que no repueble la hoja.
    lecturaId.current += 1;
    setAbierto(false);
    setError(null);
    setFilas([]);
    setNombreArchivo("");
    setLeyendo(false);
  };

  const exportar = () => {
    const contenido = productos
      .map((producto) => {
        // Fase 42: el plan se exporta en N x $M (además del total legado).
        const cantidad = producto.cantidad_cuotas ?? "";
        const valorCuota =
          producto.precio_cuotas != null &&
          producto.cantidad_cuotas != null &&
          producto.cantidad_cuotas > 0
            ? Math.round(producto.precio_cuotas / producto.cantidad_cuotas)
            : "";
        return [
          celda(producto.nombre),
          celda(producto.codigo ?? ""),
          celda(producto.categoria ?? ""),
          celda(producto.descripcion ?? ""),
          celda(producto.precio_venta),
          celda(producto.precio_cuotas ?? ""),
          celda(cantidad),
          celda(valorCuota),
          celda(esAdmin ? producto.precio_costo : 0),
          celda(producto.stock_actual),
          celda(producto.imagen_url ?? ""),
        ].join(",");
      })
      .join("\r\n");

    descargarCsv(
      [COLUMNAS.map(celda).join(","), contenido].join("\r\n"),
      `catalogo-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    toast({ title: "Catálogo exportado", tone: "success" });
  };

  const leerArchivo = async (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0];
    // Permite volver a elegir el mismo archivo en móvil (change no se repite).
    evento.target.value = "";
    if (!archivo) return;

    const id = ++lecturaId.current;
    setError(null);
    setFilas([]);
    setNombreArchivo(archivo.name);
    setLeyendo(true);

    try {
      const extension = extensionDe(archivo.name);
      if (!EXTENSIONES.has(extension)) {
        throw new Error("Formato no permitido. Elegí un archivo .xlsx, .xls o .csv.");
      }
      if (archivo.size === 0) {
        throw new Error("El archivo está vacío.");
      }
      if (archivo.size > MAX_BYTES) {
        throw new Error(`El archivo supera el máximo de ${MAX_MB} MB.`);
      }

      const leido =
        extension === "csv"
          ? await leerCsv(archivo)
          : await leerExcel(archivo);
      if (id !== lecturaId.current) return;

      const requeridas = esAdmin
        ? COLUMNAS_OBLIGATORIAS
        : COLUMNAS_OBLIGATORIAS.filter((columna) => columna !== "Precio_Costo");
      const faltantes = requeridas.filter(
        (columna) => !leido.columnas.includes(columna),
      );
      if (faltantes.length > 0) {
        throw new Error(`Faltan columnas: ${faltantes.join(", ")}.`);
      }
      if (leido.filas.length === 0) {
        throw new Error("El archivo no tiene productos.");
      }
      if (leido.filas.length > MAX_FILAS) {
        throw new Error(`El archivo supera el máximo de ${MAX_FILAS} filas.`);
      }

      setFilas(leido.filas);
    } catch (fallo) {
      if (id === lecturaId.current) {
        setError(fallo instanceof Error ? fallo.message : "No pudimos leer el archivo.");
      }
    } finally {
      if (id === lecturaId.current) setLeyendo(false);
    }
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
      const precioCosto = esAdmin ? numero(fila.Precio_Costo) : 0;
      const stockCrudo = numero(fila.Stock_Actual);
      const stock = Math.trunc(stockCrudo);
      const valoresValidos =
        Number.isFinite(precioVenta) &&
        precioVenta >= 0 &&
        (!esAdmin || (Number.isFinite(precioCosto) && precioCosto >= 0)) &&
        Number.isFinite(stockCrudo) &&
        Number.isInteger(stockCrudo) &&
        stockCrudo >= 0;
      if (!valoresValidos) {
        setError(
          `Fila ${indice + 2}: precios inválidos o stock no entero/mayor o igual a 0.`,
        );
        return;
      }

      // Fase 42: plan en cuotas N x $M (columnas opcionales).
      // `Precio_Cuotas` sigue siendo el TOTAL (compatibilidad con la Fase 41).
      const totalCrudo = String(fila.Precio_Cuotas ?? "").trim();
      const cantidadCrudo = String(fila.Cantidad_Cuotas ?? "").trim();
      const valorCrudo = String(fila.Valor_Cuota ?? "").trim();

      const hayCantidad = cantidadCrudo !== "";
      const hayValor = valorCrudo !== "";
      if (hayCantidad !== hayValor) {
        setError(
          `Fila ${indice + 2}: completá Cantidad_Cuotas y Valor_Cuota, o dejá las dos vacías.`,
        );
        return;
      }

      let cantidadCuotas: number | null = null;
      let precioCuotas: number | null = null;

      if (hayCantidad && hayValor) {
        const n = numero(cantidadCrudo);
        const m = numero(valorCrudo);
        if (!Number.isInteger(n) || n < 1 || n > 48) {
          setError(
            `Fila ${indice + 2}: la cantidad de cuotas tiene que ser un entero entre 1 y 48.`,
          );
          return;
        }
        if (!(m > 0)) {
          setError(
            `Fila ${indice + 2}: el valor de cada cuota tiene que ser mayor a 0.`,
          );
          return;
        }
        cantidadCuotas = n;
        precioCuotas = Math.round(n * m * 100) / 100;
        if (precioCuotas > 9_999_999_999) {
          setError(`Fila ${indice + 2}: el total en cuotas es demasiado alto.`);
          return;
        }
      }

      // Total explícito (legado): si vino junto al plan, tiene que coincidir.
      if (totalCrudo !== "") {
        const total = numero(totalCrudo);
        if (!Number.isFinite(total) || total < 0) {
          setError(
            `Fila ${indice + 2}: Precio_Cuotas tiene que ser un número mayor o igual a 0.`,
          );
          return;
        }
        if (total > 0) {
          if (precioCuotas != null && Math.abs(total - precioCuotas) > 0.01) {
            setError(
              `Fila ${indice + 2}: Precio_Cuotas no coincide con Cantidad_Cuotas × Valor_Cuota.`,
            );
            return;
          }
          if (precioCuotas == null) precioCuotas = total;
        }
      }

      if (precioCuotas != null && precioCuotas < precioVenta) {
        setError(
          `Fila ${indice + 2}: el total en cuotas no puede ser menor al precio de contado.`,
        );
        return;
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
        cantidad_cuotas: cantidadCuotas,
        precio_costo: esAdmin ? precioCosto : 0,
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
    cerrarImportacion();
    onImported?.();
    toast({
      title: `${inserts.length} productos importados`,
      description: "El catálogo local se actualizó desde Supabase.",
      tone: "success",
    });
  };

  const total = useMemo(() => filas.length, [filas]);
  const formatoArchivo = nombreArchivo
    ? extensionDe(nombreArchivo).toUpperCase()
    : "";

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
        onClose={cerrarImportacion}
        title="Importar Catálogo"
        description="Subí un archivo Excel (.xlsx/.xls) o CSV (.csv) con las mismas columnas que exportaste."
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

          <label
            htmlFor={inputId}
            className="focus-ring relative flex w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-surface-2/40 px-4 py-8 text-center transition hover:bg-surface-2 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30"
          >
            {/*
              El input real cubre todo el recuadro (opacity-0). Así el picker
              nativo se abre con un tap directo en Android, iOS y PWA, sin el
              `click()` programático sobre un input `sr-only` que iOS ignora.
            */}
            <input
              id={inputId}
              type="file"
              accept={ACEPTA_ARCHIVOS}
              onChange={(evento) => void leerArchivo(evento)}
              aria-label="Elegir archivo Excel o CSV"
              aria-busy={leyendo}
              className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
            />
            {leyendo ? (
              <LoaderCircle
                aria-hidden="true"
                className="h-7 w-7 animate-spin text-ink-3"
              />
            ) : (
              <Upload aria-hidden="true" className="h-7 w-7 text-ink-3" />
            )}
            <span className="mt-2 text-sm font-semibold text-ink">
              {leyendo
                ? "Leyendo archivo…"
                : nombreArchivo || "Elegir archivo Excel o CSV"}
            </span>
            <span className="mt-1 text-xs text-ink-2">
              {leyendo
                ? "Un momento"
                : total > 0
                  ? `${total} filas detectadas${formatoArchivo ? ` · ${formatoArchivo}` : ""}`
                  : `Formatos .xlsx, .xls y .csv · máx. ${MAX_MB} MB`}
            </span>
          </label>

          <p className="text-xs text-ink-3">
            Columnas: {COLUMNAS.join(", ")}.
          </p>

          {error ? (
            <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft/40 px-3 py-2 text-sm text-danger">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={cerrarImportacion}>
              Cancelar
            </Button>
            <Button
              onClick={() => void importar()}
              loading={importando}
              disabled={total === 0 || leyendo}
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
