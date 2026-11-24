import {
  categoriasCatalogo,
  filtrarCatalogo,
  filtrarPorPromocion,
  filtrarProductosPorCategoria,
  type FiltroPromocion,
  type ProductoCatalogo,
} from "./catalogo.ts";
import {
  ocasionActiva,
  type OcasionEstacional,
} from "./calendarioEstacional.ts";
import {
  priorizarCatalogo,
  temporadaDeFecha,
  type TemporadaCatalogo,
} from "./temporadasCatalogo.ts";
import {
  combinarCategorias,
  expandirIntencion,
  filtrarPorIntencion,
} from "./interesesCatalogo.ts";
import {
  DEMO_PRODUCTOS,
  DEMO_PROMO,
  type DemoProducto,
} from "./demoData.ts";

/**
 * Motor puro de la demo interactiva.
 *
 * Traduce el escenario elegido (fecha simulada) a una ocasión/temporada y
 * ordena el catálogo de ejemplo con los mismos motores que el catálogo real.
 * No toca Supabase, rutas ni almacenamiento: todo es determinista para una
 * fecha, lo que además hace testeable la demo.
 */

export type EscenarioId = "navidad" | "dia-madre" | "reyes" | "semana";

export interface EscenarioDemo {
  id: EscenarioId;
  etiqueta: string;
  fechaISO: string;
  /** Texto corto para el selector: "10 días antes de Navidad". */
  nota: string;
}

function dosDigitos(valor: number): string {
  return String(valor).padStart(2, "0");
}

function isoLocal(anio: number, mes: number, dia: number): string {
  const fecha = new Date(anio, mes - 1, dia);
  return `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(
    fecha.getDate(),
  )}`;
}

function restarDias(fechaIso: string, dias: number): string {
  const [anio, mes, dia] = fechaIso.split("-").map(Number);
  return isoLocal(anio, mes, dia - dias);
}

/** Tercer domingo de octubre (Día de la Madre en Argentina). */
function tercerDomingoOctubre(anio: number): string {
  const primero = new Date(anio, 9, 1);
  const offset = (7 - primero.getDay()) % 7;
  return isoLocal(anio, 10, 1 + offset + 14);
}

/** Formatea `YYYY-MM-DD` como `dd/mm/aaaa` sin depender del locale. */
export function formatearFechaDemo(fechaIso: string): string {
  const [anio, mes, dia] = fechaIso.split("-");
  if (!anio || !mes || !dia) return fechaIso;
  return `${dia}/${mes}/${anio}`;
}

/**
 * Escenarios de la demo. La fecha se calcula a partir de `hoyISO` para que
 * Navidad, Día de la Madre y Reyes siempre sean futuros y la ventana esté
 * abierta, sin importar cuándo se abra la demo.
 */
export function escenariosDemo(hoyISO: string): EscenarioDemo[] {
  const anio = Number(hoyISO.slice(0, 4)) || new Date().getFullYear();

  const anioNavidad = hoyISO > `${anio}-12-25` ? anio + 1 : anio;
  const madre = tercerDomingoOctubre(anio);
  const anioMadre = madre < hoyISO ? anio + 1 : anio;
  const fechaMadre = restarDias(tercerDomingoOctubre(anioMadre), 8);
  const anioReyes = hoyISO > `${anio}-01-06` ? anio + 1 : anio;

  return [
    {
      id: "navidad",
      etiqueta: "Navidad",
      fechaISO: `${anioNavidad}-12-15`,
      nota: "10 días antes de Navidad",
    },
    {
      id: "dia-madre",
      etiqueta: "Día de la Madre",
      fechaISO: fechaMadre,
      nota: "8 días antes del Día de la Madre",
    },
    {
      id: "reyes",
      etiqueta: "Reyes",
      fechaISO: `${anioReyes}-01-04`,
      nota: "2 días antes de Reyes",
    },
    {
      id: "semana",
      etiqueta: "Esta semana",
      fechaISO: hoyISO,
      nota: `Fecha real de hoy: ${formatearFechaDemo(hoyISO)}`,
    },
  ];
}

export function escenarioPorId(
  id: EscenarioId,
  hoyISO: string,
): EscenarioDemo {
  const escenarios = escenariosDemo(hoyISO);
  return (
    escenarios.find((escenario) => escenario.id === id) ?? escenarios[0]
  );
}

/** Convierte el fixture a la forma que consumen los motores del catálogo. */
export function productosDemo(): ProductoCatalogo[] {
  return DEMO_PRODUCTOS.map((producto: DemoProducto) => ({
    id: producto.id,
    slug: producto.slug,
    nombre: producto.nombre,
    categoria: producto.categoria,
    codigo: producto.codigo,
    descripcion: producto.descripcion,
    precio_venta: producto.precio,
    precio_oferta: producto.precioOferta ?? null,
    precio_cuotas: producto.precioCuotas ?? null,
    cantidad_cuotas: producto.cantidadCuotas ?? null,
    etiquetas: [...producto.etiquetas],
    stock_actual: producto.stock,
    imagen_url: producto.imagen,
  }));
}

export const FILTROS_DEMO: ReadonlyArray<{
  valor: FiltroPromocion | null;
  etiqueta: string;
}> = [
  { valor: null, etiqueta: "Todo" },
  { valor: "ofertas", etiqueta: "Ofertas" },
  { valor: "novedades", etiqueta: "Novedades" },
  { valor: "temporada", etiqueta: "Temporada" },
  { valor: "vendidos", etiqueta: "Más vendidos" },
];

/** Preferencias rápidas mapeadas a las categorías reales de la demo. */
export const PREFERENCIAS_DEMO: ReadonlyArray<{
  id: string;
  etiqueta: string;
  categorias: readonly string[];
}> = [
  { id: "para-mi", etiqueta: "Para mí", categorias: ["Ropa", "Accesorios", "Perfumes"] },
  { id: "para-regalar", etiqueta: "Para regalar", categorias: ["Perfumes", "Accesorios", "Hogar"] },
  { id: "hogar", etiqueta: "Hogar y familia", categorias: ["Hogar"] },
];

/** Etiquetas de ocasión internas que entiende la demo. */
const OCASION_POR_ETIQUETA: Record<string, string> = {
  "Día de la Madre": "dia-madre",
  "Día del Padre": "dia-padre",
  "Día del Niño": "dia-nino",
  Navidad: "navidad",
  Reyes: "reyes",
};

export interface OpcionesCatalogoDemo {
  escenario: EscenarioDemo;
  texto?: string;
  categoria?: string | null;
  filtro?: FiltroPromocion | null;
  preferencias?: readonly string[];
  productos?: readonly ProductoCatalogo[];
}

export interface ResultadoCatalogoDemo {
  ocasion: OcasionEstacional | null;
  temporada: TemporadaCatalogo;
  destacados: ProductoCatalogo[];
  visibles: ProductoCatalogo[];
  categorias: string[];
  /** Etiqueta detectada por la intención ("Día de la Madre", "Regalo"). */
  etiquetaIntencion: string | null;
  conteos: Array<{ valor: FiltroPromocion | null; etiqueta: string; cantidad: number }>;
  total: number;
}

/**
 * Catálogo para el escenario: ordena por ocasión/temporada, aplica intención,
 * texto, categoría, preferencias y chips. Las destacadas se ocultan cuando la
 * persona ya está filtrando para no duplicar la grilla.
 */
export function catalogoDemo({
  escenario,
  texto = "",
  categoria = null,
  filtro = null,
  preferencias = [],
  productos = productosDemo(),
}: OpcionesCatalogoDemo): ResultadoCatalogoDemo {
  const { fechaISO } = escenario;
  const ocasion = ocasionActiva(fechaISO);
  const temporada = temporadaDeFecha(fechaISO);
  const ordenBase = priorizarCatalogo(productos, {
    hoyISO: fechaISO,
    ocasion,
    temporada,
  });
  // Los productos marcados para la campaña van primero, sin ocultar el resto.
  const etiquetaOcasion = ocasion ? `ocasion:${ocasion.id}` : null;
  const ordenados = etiquetaOcasion
    ? [
        ...ordenBase.filter((producto) =>
          (producto.etiquetas ?? []).includes(etiquetaOcasion),
        ),
        ...ordenBase.filter(
          (producto) => !(producto.etiquetas ?? []).includes(etiquetaOcasion),
        ),
      ]
    : ordenBase;
  const categorias = categoriasCatalogo(productos);
  const expansion = expandirIntencion(texto, categorias, productos);
  const categoriasPreferidas = preferencias.flatMap(
    (id) =>
      PREFERENCIAS_DEMO.find((preferencia) => preferencia.id === id)
        ?.categorias ?? [],
  );
  const seleccion = {
    categorias: combinarCategorias(categoriasPreferidas, expansion.categorias),
    palabrasClave: expansion.palabrasClave,
  };
  const conIntencion =
    seleccion.categorias.length > 0 || seleccion.palabrasClave.length > 0;

  let base = conIntencion
    ? filtrarPorIntencion(ordenados, seleccion)
    : ordenados;

  // Si la frase activó una ocasión concreta, priorizamos los productos que la
  // dueña marcó para esa campaña (si hay); así "regalo para mamá" no devuelve
  // todo el catálogo solo porque todas las categorías son regalables.
  const ocasionId = expansion.etiqueta
    ? OCASION_POR_ETIQUETA[expansion.etiqueta]
    : null;
  if (ocasionId) {
    const marcados = base.filter((producto) =>
      (producto.etiquetas ?? []).includes(`ocasion:${ocasionId}`),
    );
    if (marcados.length > 0) base = marcados;
  }

  // Si la frase activó una regla (ocasión/regalo), el texto crudo ya no filtra:
  // "regalo para mamá" no aparece literal en los nombres.
  if (texto.trim() && !expansion.etiqueta) {
    base = filtrarCatalogo(base, texto, null);
  }
  if (categoria) {
    base = filtrarProductosPorCategoria(base, categoria);
  }

  const conteos = FILTROS_DEMO.map((opcionFiltro) => ({
    ...opcionFiltro,
    cantidad: filtrarPorPromocion(base, opcionFiltro.valor).length,
  }));

  const visibles = filtrarPorPromocion(base, filtro);
  const filtrando =
    Boolean(texto.trim()) ||
    Boolean(categoria) ||
    Boolean(filtro) ||
    preferencias.length > 0;
  const destacados = filtrando
    ? []
    : ordenados
        .filter((producto) => Number(producto.stock_actual) > 0)
        .slice(0, 3);

  return {
    ocasion,
    temporada,
    destacados,
    visibles,
    categorias,
    etiquetaIntencion: expansion.etiqueta,
    conteos,
    total: productos.length,
  };
}

/** Fin de la promo simulada: 2 días después de la fecha del escenario. */
export function finPromoDemo(escenario: EscenarioDemo): string {
  const [anio, mes, dia] = escenario.fechaISO.split("-").map(Number);
  return new Date(
    anio,
    mes - 1,
    dia + DEMO_PROMO.duracionDias,
    18,
    0,
    0,
  ).toISOString();
}

/** Reloj simulado de la demo: arranca al mediodía del escenario. */
export function inicioRelojDemo(escenario: EscenarioDemo): number {
  const [anio, mes, dia] = escenario.fechaISO.split("-").map(Number);
  return new Date(anio, mes - 1, dia, 12, 0, 0).getTime();
}
