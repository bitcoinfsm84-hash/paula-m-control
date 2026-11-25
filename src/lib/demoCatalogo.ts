/**
 * Funciones para el catálogo de demo.
 * 
 * Estas funciones consumen datos de demo de forma local (demoData.ts) o desde
 * la API del servidor que lee de Supabase (demo_catalogo_publico RPC).
 */

import { DEMO_PRODUCTOS, type DemoProducto } from "./demoData.ts";

export type EscenarioId = "semana" | "navidad" | "dia-madre" | "reyes";

export type FiltroPromocion = "ofertas" | "nuevo" | "mas-vendido" | string;

/**
 * Mapeo de IDs de preferencia a categorías.
 * Los IDs son "hogar", "calzado", etc.; las categorías son "Hogar", "Calzado", etc.
 */
const MAPEO_PREFERENCIAS_CATEGORIAS: Record<string, string> = {
  hogar: "Hogar",
  calzado: "Calzado",
  perfumes: "Perfumes",
  accesorios: "Accesorios",
};

export interface EscenarioDemo {
  id: EscenarioId;
  fechaISO: string;
  nota: string;
  etiqueta: string;
}

export interface OccasionInfo {
  etiqueta: string;
  diasRestantes: number;
}

export interface TemporadaInfo {
  etiqueta: string;
}

export interface ConteoFiltro {
  etiqueta: string;
  valor: FiltroPromocion;
  cantidad: number;
}

export interface CatalogoDemo {
  ocasion: OccasionInfo | null;
  destacados: ProductoCatalogo[];
  total: number;
  visibles: ProductoCatalogo[];
  etiquetaIntencion: string | null;
  temporada: TemporadaInfo;
  categorias: string[];
  conteos: ConteoFiltro[];
  ocioEtiquetas: string[];
}

export const PREFERENCIAS_DEMO = [
  { id: "hogar", etiqueta: "Hogar" },
  { id: "calzado", etiqueta: "Calzado" },
  { id: "perfumes", etiqueta: "Perfumes" },
  { id: "accesorios", etiqueta: "Accesorios" },
];

export const FILTROS_DEMO = [
  { valor: "ofertas", etiqueta: "Ofertas", etiquetaIntencion: "Oferta" },
  { valor: "nuevo", etiqueta: "Nuevo", etiquetaIntencion: "Nuevo" },
  { valor: "mas-vendido", etiqueta: "Más vendido", etiquetaIntencion: "Más vendido" },
];

/**
 * Producto de catálogo con snake_case (como los devuelve las RPC públicas).
 * Extiende ProductoCatalogo del catalogo público para manejar datos de demo.
 */
export interface ProductoCatalogo {
  id: string;
  slug?: string | null;
  nombre: string;
  categoria: string | null;
  descripcion: string | null;
  codigo?: string | null;
  variantes?: VarianteCatalogo[];
  precio_venta: number;
  precio_cuotas?: number | null;
  cantidad_cuotas?: number | null;
  precio_oferta?: number | null;
  promo_cuotas?: number | null;
  promo_monto?: number | null;
  etiquetas?: string[];
  guia_talles?: string | null;
  oculto?: boolean;
  oculto_hasta?: string | null;
  stock_actual: number;
  imagen_url: string | null;
  imagenes?: string[] | null;
}

export interface VarianteCatalogo {
  color: string;
  imagen?: string | null;
}

/**
 * Transforma DemoProducto a ProductoCatalogo (snake_case).
 */
function aProductoCatalogo(producto: DemoProducto): ProductoCatalogo {
  return {
    id: producto.id,
    slug: producto.slug || null,
    nombre: producto.nombre,
    categoria: producto.categoria,
    descripcion: producto.descripcion || null,
    codigo: producto.codigo || null,
    variantes: undefined,
    precio_venta: producto.precio,
    precio_oferta: producto.precioOferta ?? null,
    precio_cuotas: producto.precioCuotas ?? null,
    cantidad_cuotas: producto.cantidadCuotas,
    promo_cuotas: undefined,
    promo_monto: undefined,
    etiquetas: producto.etiquetas as string[],
    guia_talles: null,
    oculto: undefined,
    oculto_hasta: undefined,
    stock_actual: producto.stock,
    imagen_url: producto.imagen || null,
    imagenes: undefined,
  };
}

/**
 * Productos de demo como los usa el catálogo público (snake_case).
 */
export function productosDemo(): ProductoCatalogo[] {
  if (!DEMO_PRODUCTOS) return [];
  return (DEMO_PRODUCTOS as DemoProducto[]).map(aProductoCatalogo);
}

/**
 * Escenarios disponibles para la demo.
 */
export function escenariosDemo(fechaISO: string): EscenarioDemo[] {
  return [
    { id: "navidad", fechaISO: "2026-12-15", nota: "15 días antes de Navidad", etiqueta: "Navidad" },
    { id: "dia-madre", fechaISO: "2027-10-09", nota: "Día de la Madre 2027", etiqueta: "Día de la Madre" },
    { id: "reyes", fechaISO: "2027-01-04", nota: "Reyes Magos 2027", etiqueta: "Reyes Magos" },
    { id: "semana", fechaISO, nota: "Escenario de hoy", etiqueta: "Semana" },
  ];
}

export function escenarioPorId(id: EscenarioId, fechaISO: string | null | undefined): EscenarioDemo {
  const escenarios = escenariosDemo(fechaISO ?? "");
  return escenarios.find(e => e.id === id) ?? escenarios[0];
}

export function formatearFechaDemo(fechaISO: string | null | undefined): string {
  if (!fechaISO) return "";
  const [año, mes, día] = fechaISO.split("-");
  return `${día}/${mes}/${año}`;
}

export function inicioRelojDemo(escenario: EscenarioDemo): number {
  const [año, mes, día] = escenario.fechaISO.split("-").map(Number);
  const fecha = new Date(año, mes - 1, día, 12, 0, 0, 0);
  return fecha.getTime();
}

export function finPromoDemo(escenario: EscenarioDemo): number {
  const inicio = inicioRelojDemo(escenario);
  return inicio + 2 * 24 * 60 * 60 * 1000;
}

/**
 * Transforma etiqueta de ocasión a ID (ej: "Día de la Madre" -> "dia-madre").
 */
function etiquetaAIdOcasion(etiqueta: string | null | undefined): string | null {
  if (!etiqueta) return null;
  const mapeo: Record<string, string> = {
    "Día de la Madre": "dia-madre",
    "Navidad": "navidad",
    "Reyes Magos": "reyes",
  };
  return mapeo[etiqueta] ?? null;
}

/**
 * Genera el catálogo de demo para un escenario dado.
 */
export function catalogoDemo(params: {
  escenario: EscenarioDemo;
  texto?: string;
  categoria?: string | null;
  filtro?: FiltroPromocion | null;
  preferencias?: string[];
  productos?: ProductoCatalogo[];
}): CatalogoDemo {
  const texto = params.texto ?? "";
  const categoria = params.categoria ?? null;
  const filtro = params.filtro ?? null;
  const preferencias = params.preferencias ?? [];
  const fechaEscenario = params.escenario.fechaISO;
  const productos = params.productos ?? productosDemo();
  
  const ocasion = detectarOcasion(fechaEscenario);
  const ocasionEtiqueta = ocasion?.etiqueta ?? null;
  
  // Detectar intención de ocasión del texto de búsqueda
  const etiquetaIntencion = detectarEtiquetaIntencion(texto, ocasionEtiqueta);
  const idOcasionIntencion = etiquetaAIdOcasion(etiquetaIntencion);
  
  // Si hay intención de ocasión detectada, filtrar SOLO por esa ocasión
  // (evitamos filtrar por texto literal que no coincidiría con ningún producto)
  const productosBase = idOcasionIntencion 
    ? productos.filter(p => (p.etiquetas ?? []).includes(`ocasion:${idOcasionIntencion}`))
    : productos;
  
  // Cuando hay intención de ocasión, ignorar el filtro por texto
  // ya que el texto de búsqueda puede ser genérico ("un regalo para mamá")
  const textoForFilter = texto && !idOcasionIntencion ? texto : "";
  
  const visibles = filtrarProductosDemo(textoForFilter, categoria, filtro, preferencias, productosBase);
  const categorias = obtenerCategoriasProductos(productos);
  const conteos = contarPorFiltro(ocasionEtiqueta);
  const destacados = obtenerDestacados(visibles, ocasionEtiqueta);
  const temporada = {
    etiqueta: ocasion?.etiqueta ?? "Todo el catálogo",
  };

  function detectarOcasion(fecha: string): OccasionInfo | null {
    const hoy = new Date();
    const fechaEscenario = new Date(fecha);
    const diffDias = Math.ceil((fechaEscenario.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
    
    if (diffDias <= 40 && diffDias >= 15) {
      return { etiqueta: "Navidad", diasRestantes: diffDias };
    }
    if (diffDias >= 7 && diffDias <= 30) {
      return { etiqueta: "Día de la Madre", diasRestantes: diffDias };
    }
    if (diffDias >= 1 && diffDias <= 10) {
      return { etiqueta: "Reyes Magos", diasRestantes: diffDias };
    }
    return null;
  }

  function filtrarProductosDemo(
    textoFilter: string,
    categoriaFilter: string | null,
    filtroFilter: FiltroPromocion | null,
    preferenciasFilter: string[],
    prods: ProductoCatalogo[]
  ): ProductoCatalogo[] {
    return prods.filter(p => {
      const textoMatch = !textoFilter ||
        p.nombre!.toLowerCase().includes(textoFilter.toLowerCase()) ||
        (p.codigo ?? "").toLowerCase().includes(textoFilter.toLowerCase());
      const categoriaMatch = !categoriaFilter || p.categoria === categoriaFilter;
      const filtroMatch = !filtroFilter || filtroAplica(p, filtroFilter);
      // preferenciasFilter es un array de IDs (hogar, calzado, etc.) que deben mapearse a categorías
      const preferenciaMatch = preferenciasFilter.length === 0 ||
        preferenciasFilter.some(id => {
          const categoria = MAPEO_PREFERENCIAS_CATEGORIAS[id];
          return categoria ? p.categoria === categoria : false;
        });
      return textoMatch && categoriaMatch && filtroMatch && preferenciaMatch;
    });
  }

  function filtroAplica(producto: ProductoCatalogo, filtro: string): boolean {
    if (!filtro) return true;
    switch (filtro) {
      case "ofertas":
        return (producto.precio_oferta != null && producto.precio_oferta < producto.precio_venta) ||
               (producto.etiquetas ?? []).some(e => e.toLowerCase().includes("oferta"));
      case "nuevo":
        return (producto.etiquetas ?? []).some(e => e.toLowerCase().includes("nuevo"));
      case "mas-vendido":
        return (producto.etiquetas ?? []).some(e => e.toLowerCase().includes("vendido"));
      default:
        return true;
    }
  }

  function obtenerCategoriasProductos(prods: ProductoCatalogo[]): string[] {
    return Array.from(new Set(prods.map(p => p.categoria ?? "Otros"))).sort();
  }

  function contarPorFiltro(ocasionEtiqueta: string | null): ConteoFiltro[] {
    const ofertas = productos.filter(p => 
      (p.precio_oferta != null && p.precio_oferta < p.precio_venta) ||
      (p.etiquetas ?? []).some(e => e.toLowerCase().includes("oferta"))
    ).length;
    const nuevos = productos.filter(p => 
      (p.etiquetas ?? []).some(e => e.toLowerCase().includes("nuevo"))
    ).length;
    const masVendido = productos.filter(p => 
      (p.etiquetas ?? []).some(e => e.toLowerCase().includes("vendido"))
    ).length;
    
    const result: ConteoFiltro[] = [
      { etiqueta: "Ofertas", valor: "ofertas", cantidad: ofertas },
      { etiqueta: "Nuevo", valor: "nuevo", cantidad: nuevos },
      { etiqueta: "Más vendido", valor: "mas-vendido", cantidad: masVendido },
    ];
    
    if (ocasionEtiqueta) {
      const ocasionProductos = productos.filter(p => (p.etiquetas ?? []).some(e => e.includes(ocasionEtiqueta)));
      if (ocasionProductos.length > 0) {
        result.push({ 
          etiqueta: ocasionEtiqueta, 
          valor: ocasionEtiqueta.toLowerCase().replace(/\s+/g, "-") as FiltroPromocion, 
          cantidad: ocasionProductos.length 
        });
      }
    }
    
    return result.filter(f => f.cantidad > 0);
  }

  function obtenerDestacados(visibles: ProductoCatalogo[], ocasion: string | null): ProductoCatalogo[] {
    if (!visibles.length) return [];
    
    if (ocasion) {
      const ocasionProductos = visibles.filter(p => 
        (p.etiquetas ?? []).some(e => e.includes(ocasion))
      );
      if (ocasionProductos.length >= 3) {
        return ocasionProductos.slice(0, 3);
      }
    }
    
    const ofertas = visibles.filter(p => 
      (p.precio_oferta != null && p.precio_oferta < p.precio_venta)
    );
    if (ofertas.length >= 3) {
      return ofertas.slice(0, 3);
    }
    
    return visibles.slice(0, 3);
  }

  function detectarEtiquetaIntencion(texto: string, ocasion: string | null): string | null {
    const textoLower = texto.toLowerCase();
    
    if (textoLower.includes("mamá") || textoLower.includes("madre")) {
      return "Día de la Madre";
    }
    if (textoLower.includes("navidad") || textoLower.includes("regalo")) {
      return "Navidad";
    }
    if (textoLower.includes("reyes") || textoLower.includes("en abril")) {
      return "Reyes Magos";
    }
    
    return ocasion ?? null;
  }

  return {
    ocasion,
    destacados,
    total: productos.length,
    visibles,
    etiquetaIntencion,
    temporada,
    categorias,
    conteos,
    ocioEtiquetas: categorias,
  };
}

// Re-export from demoData for backward compatibility
export { DEMO_NEGOCIO, DEMO_VENDEDORA, DEMO_DUENA, DEMO_PROMO, DEMO_VENTAS, DEMO_CAJA } from "./demoData.ts";