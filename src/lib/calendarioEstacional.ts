import {
  preciosProducto,
  type ProductoCatalogo,
} from "./catalogo.ts";

/**
 * Calendario comercial argentino mínimo, sin dependencias ni feriados
 * inventados. Las fechas móviles se calculan por año:
 * - Día de la Madre: tercer domingo de octubre.
 * - Día del Padre: tercer domingo de junio.
 * - Día del Niño: tercer domingo de agosto.
 * - Navidad: 25 de diciembre.
 *
 * La ventana se abre N días antes del evento y se cierra el mismo día.
 */

export type OcasionId =
  | "dia-madre"
  | "dia-padre"
  | "dia-nino"
  | "navidad"
  | "fin-de-anio"
  | "reyes";

export interface OcasionEstacional {
  id: OcasionId;
  etiqueta: string;
  fecha: string;
  inicioVentana: string;
  diasRestantes: number;
  categorias: string[];
  palabrasClave: string[];
}

/** Ocasiones internas que la dueña puede marcar en el producto. */
export const OCASIONES_INTERNAS = [
  { id: "navidad", etiqueta: "Navidad" },
  { id: "reyes", etiqueta: "Reyes" },
  { id: "dia-madre", etiqueta: "Día de la Madre" },
  { id: "dia-padre", etiqueta: "Día del Padre" },
  { id: "dia-nino", etiqueta: "Día del Niño" },
  { id: "cumpleanos", etiqueta: "Cumpleaños / Regalo" },
  { id: "san-valentin", etiqueta: "San Valentín / Pareja" },
  { id: "dia-mujer", etiqueta: "Día de la Mujer" },
  { id: "dia-amigo", etiqueta: "Día del Amigo" },
  { id: "vuelta-clases", etiqueta: "Vuelta a clases" },
  { id: "hogar-mudanza", etiqueta: "Hogar / Mudanza" },
  { id: "bebe-nacimiento", etiqueta: "Bebé / Nacimiento" },
  { id: "aniversario", etiqueta: "Aniversario" },
  { id: "uso-diario", etiqueta: "Uso diario / Básico" },
] as const;

export const PREFIJO_OCASION_INTERNA = "ocasion:";

export function etiquetaOcasionInterna(id: string): string {
  return `${PREFIJO_OCASION_INTERNA}${id}`;
}

export function esEtiquetaOcasionInterna(etiqueta: string): boolean {
  return String(etiqueta).toLowerCase().startsWith(PREFIJO_OCASION_INTERNA);
}

export function ocasionesInternasDe(
  etiquetas: readonly string[] | null | undefined,
): string[] {
  return (etiquetas ?? [])
    .filter(esEtiquetaOcasionInterna)
    .map((etiqueta) =>
      String(etiqueta).slice(PREFIJO_OCASION_INTERNA.length).trim().toLowerCase(),
    )
    .filter(Boolean);
}

/** Motivo visual de la insignia, siempre ligado a la ocasión. */
export type MotivoOcasion =
  | "regalo"
  | "madre"
  | "padre"
  | "nino"
  | "generico";

export function motivoOcasion(id: OcasionId | string): MotivoOcasion {
  switch (id) {
    case "navidad":
    case "reyes":
      return "regalo";
    case "dia-madre":
      return "madre";
    case "dia-padre":
      return "padre";
    case "dia-nino":
      return "nino";
    default:
      return "generico";
  }
}

/** Descripción del adorno, compartida por la UI y los tests. */
export function descripcionAdornoOcasion(motivo: MotivoOcasion): string {
  switch (motivo) {
    case "regalo":
      return "Caja de regalo con moño navideño";
    case "madre":
      return "Corazón con flor";
    case "padre":
      return "Herramienta dorada";
    case "nino":
      return "Gorro de fiesta con estrella";
    default:
      return "Estrella festiva";
  }
}

/** La caída ambiental sólo existe mientras haya una ocasión activa. */
export function debeMostrarCaidaFestiva(
  ocasion: OcasionEstacional | null | undefined,
): boolean {
  return Boolean(ocasion);
}

/**
 * Configuración visual compartida por la capa y los tests.
 * La capa va por encima del contenido, pero nunca intercepta eventos.
 */
export const CAIDA_FESTIVA_Z_INDEX = 25;
export const CAIDA_FESTIVA_POINTER_EVENTS = "none";
export const CAIDA_FESTIVA_REDUCED_MOTION = "none";

export interface ParticulaCaidaFestiva {
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  giro: number;
}

/** Pocas partículas, chicas, lentas y con giro mínimo. */
export const PARTICULAS_CAIDA_FESTIVA: readonly ParticulaCaidaFestiva[] = [
  { left: 6, top: 4, size: 20, duration: 46, delay: -2, drift: 8, giro: 4 },
  { left: 23, top: 18, size: 18, duration: 52, delay: -18, drift: -7, giro: -3 },
  { left: 41, top: 33, size: 24, duration: 44, delay: -33, drift: 9, giro: 5 },
  { left: 59, top: 48, size: 19, duration: 50, delay: -12, drift: -8, giro: -4 },
  { left: 76, top: 63, size: 22, duration: 54, delay: -27, drift: 7, giro: 3 },
  { left: 89, top: 78, size: 18, duration: 48, delay: -40, drift: -6, giro: -2 },
  { left: 31, top: 88, size: 21, duration: 42, delay: -6, drift: 8, giro: 4 },
  { left: 68, top: 12, size: 19, duration: 56, delay: -23, drift: -7, giro: -3 },
];

export const CAIDA_FESTIVA_LIMITES = {
  maxParticulas: 9,
  minTamano: 18,
  maxTamano: 24,
  maxGiro: 5,
  minDuracion: 40,
  maxDrift: 9,
} as const;

/** Símbolos disponibles para la caída, según la ocasión. */
export type SimboloFestivo =
  | "arbol"
  | "pino"
  | "cara-papa-noel"
  | "papa-noel"
  | "reno"
  | "gorro"
  | "regalo"
  | "regalos"
  | "muneco-nieve"
  | "copo"
  | "caramelo"
  | "bota"
  | "corona"
  | "esfera"
  | "campana"
  | "guirnalda"
  | "galletita"
  | "taza"
  | "trineo"
  | "moño"
  | "manopla"
  | "corazon"
  | "flor"
  | "herramienta"
  | "fiesta"
  | "estrella";

const SIMBOLOS_NAVIDAD: readonly SimboloFestivo[] = [
  "cara-papa-noel",
  "arbol",
  "pino",
  "papa-noel",
  "reno",
  "gorro",
  "regalo",
  "regalos",
  "muneco-nieve",
  "copo",
  "caramelo",
  "bota",
  "corona",
  "esfera",
  "campana",
  "guirnalda",
  "galletita",
  "taza",
  "trineo",
  "moño",
  "manopla",
  "corazon",
  "estrella",
];

/**
 * Elige una muestra estable y variada del repertorio para la cantidad de
 * partículas visible. La carita de Papá Noel entra siempre en Navidad/Reyes,
 * pero nunca se renderiza el repertorio completo a la vez.
 */
export function seleccionarSimbolosCaida(
  disponibles: readonly SimboloFestivo[],
  cantidad: number,
): readonly SimboloFestivo[] {
  const limite = Math.max(0, Math.trunc(cantidad));
  if (limite === 0) return [];

  const unicos = Array.from(new Set(disponibles));
  if (unicos.length <= limite) return unicos;

  const seleccion: SimboloFestivo[] = [];
  const carita = unicos.find((simbolo) => simbolo === "cara-papa-noel");
  if (carita) seleccion.push(carita);

  const resto = unicos.filter((simbolo) => !seleccion.includes(simbolo));
  const cupos = limite - seleccion.length;
  const paso = resto.length / Math.max(1, cupos);
  for (let indice = 0; indice < cupos; indice += 1) {
    const elegido = resto[Math.floor(indice * paso) % resto.length];
    if (elegido && !seleccion.includes(elegido)) seleccion.push(elegido);
  }

  for (const simbolo of resto) {
    if (seleccion.length >= limite) break;
    if (!seleccion.includes(simbolo)) seleccion.push(simbolo);
  }

  return seleccion.slice(0, limite);
}

export function simbolosCaidaOcasion(
  id: OcasionId | string | null | undefined,
): readonly SimboloFestivo[] {
  switch (id) {
    case "navidad":
    case "reyes":
      return SIMBOLOS_NAVIDAD;
    case "dia-madre":
      return ["corazon", "flor", "regalo", "estrella"];
    case "dia-padre":
      return ["herramienta", "regalo", "estrella", "corona"];
    case "dia-nino":
      return ["fiesta", "regalo", "estrella", "corazon"];
    case "fin-de-anio":
      return ["fiesta", "esfera", "campana", "regalo", "estrella"];
    default:
      return ["estrella"];
  }
}

const OCASIONES: Array<{
  id: OcasionId;
  etiqueta: string;
  categorias: string[];
  palabrasClave: string[];
  fecha: (anio: number) => Date;
}> = [
  {
    id: "dia-madre",
    etiqueta: "Día de la Madre",
    categorias: [
      "Perfumes",
      "Accesorios",
      "Ropa",
      "Calzado",
      "Blanquería",
      "Bazar & Hogar",
      "Hogar",
      "Carteras",
      "Pañuelos",
      "Aros",
      "Relojes",
    ],
    palabrasClave: ["perfume", "cartera", "pañuelo", "aros", "reloj", "regalo"],
    fecha: (anio) => tercerDomingo(anio, 10),
  },
  {
    id: "dia-padre",
    etiqueta: "Día del Padre",
    categorias: [
      "Herramientas",
      "Audio",
      "Tecnología",
      "Calzado",
      "Ropa",
      "Perfumes",
      "Accesorios",
    ],
    palabrasClave: ["taladro", "herramienta", "auricular", "parlante", "reloj", "regalo"],
    fecha: (anio) => tercerDomingo(anio, 6),
  },
  {
    id: "dia-nino",
    etiqueta: "Día del Niño",
    categorias: ["Juguetes", "Luces", "Audio", "Accesorios", "Ropa", "Calzado"],
    palabrasClave: ["juguete", "juego", "luz", "auricular", "mochila", "regalo"],
    fecha: (anio) => tercerDomingo(anio, 8),
  },
  {
    id: "fin-de-anio",
    etiqueta: "Fin de año",
    categorias: [
      "Perfumes",
      "Accesorios",
      "Ropa",
      "Calzado",
      "Bazar & Hogar",
      "Hogar",
      "Juguetes",
      "Tecnología",
    ],
    palabrasClave: ["regalo", "brindis", "fin de año", "fiesta", "noche", "perfume"],
    fecha: (anio) => new Date(anio, 11, 31),
  },
  {
    id: "reyes",
    etiqueta: "Reyes Magos",
    categorias: ["Juguetes", "Accesorios", "Ropa", "Calzado", "Tecnología"],
    palabrasClave: ["regalo", "juguete", "reyes", "infantil", "sorpresa"],
    fecha: (anio) => new Date(anio, 0, 6),
  },
  {
    id: "navidad",
    etiqueta: "Navidad",
    categorias: [
      "Perfumes",
      "Accesorios",
      "Ropa",
      "Calzado",
      "Bazar & Hogar",
      "Hogar",
      "Juguetes",
      "Tecnología",
    ],
    palabrasClave: ["regalo", "navidad", "perfume", "cartera", "juguete", "reloj"],
    fecha: (anio) => new Date(anio, 11, 25),
  },
];

function tercerDomingo(anio: number, mes: number): Date {
  const primero = new Date(anio, mes - 1, 1);
  const primerDomingo = 1 + ((7 - primero.getDay()) % 7);
  return new Date(anio, mes - 1, primerDomingo + 14);
}

function isoLocal(fecha: Date): string {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function sumarDias(iso: string, dias: number): string {
  const [anio, mes, dia] = iso.split("-").map(Number);
  const fecha = new Date(anio, mes - 1, dia);
  fecha.setDate(fecha.getDate() + dias);
  return isoLocal(fecha);
}

function diasEntre(desde: string, hasta: string): number {
  const a = new Date(`${desde}T00:00:00`);
  const b = new Date(`${hasta}T00:00:00`);
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86_400_000));
}

export function calendarioEstacional(
  anio: number,
  ventanaDias = 40,
): OcasionEstacional[] {
  const ventana = Number.isFinite(ventanaDias) && ventanaDias > 0
    ? Math.trunc(ventanaDias)
    : 40;

  return OCASIONES.map((ocasion) => {
    const fecha = isoLocal(ocasion.fecha(anio));
    return {
      id: ocasion.id,
      etiqueta: ocasion.etiqueta,
      fecha,
      inicioVentana: sumarDias(fecha, -ventana),
      diasRestantes: 0,
      categorias: ocasion.categorias,
      palabrasClave: ocasion.palabrasClave,
    };
  }).sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/**
 * Devuelve la ocasión cuya ventana contiene `hoyISO`, o `null` si no hay
 * campaña activa. No inventa carteles fuera de temporada.
 */
export function ocasionActiva(
  hoyISO: string,
  ventanaDias = 40,
): OcasionEstacional | null {
  const anio = Number(hoyISO.slice(0, 4));
  if (!Number.isFinite(anio)) return null;

  const candidatas = [
    ...calendarioEstacional(anio - 1, ventanaDias),
    ...calendarioEstacional(anio, ventanaDias),
    ...calendarioEstacional(anio + 1, ventanaDias),
  ]
    .filter(
      (ocasion) =>
        hoyISO >= ocasion.inicioVentana && hoyISO <= ocasion.fecha,
    )
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  const activa = candidatas[0];
  if (!activa) return null;
  return {
    ...activa,
    diasRestantes: diasEntre(hoyISO, activa.fecha),
  };
}

function normalizar(valor: string | null | undefined): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stock(producto: ProductoCatalogo): number {
  return Math.max(0, Math.trunc(Number(producto.stock_actual ?? 0)));
}

/**
 * Todos los productos reales que encajan con la ocasión, sin tope. Se usa para
 * "Ver todos" en el catálogo; mantiene el orden de afinidad y precio.
 */
export function productosDeOcasion(
  productos: readonly ProductoCatalogo[],
  ocasion: OcasionEstacional | null,
  excluir: readonly string[] = [],
): ProductoCatalogo[] {
  if (!ocasion) return [];
  const excluidos = new Set(excluir);
  const categorias = ocasion.categorias.map(normalizar);
  const palabras = ocasion.palabrasClave.map(normalizar);

  return productos
    .filter((producto) => !excluidos.has(producto.id) && stock(producto) > 0)
    .map((producto) => {
      const internas = ocasionesInternasDe(producto.etiquetas);
      if (internas.length > 0) {
        return {
          producto,
          puntaje: internas.includes(ocasion.id) ? 120 : 0,
        };
      }

      const categoria = normalizar(producto.categoria);
      const nombre = normalizar(producto.nombre);
      const tags = (producto.etiquetas ?? []).map(normalizar);
      let puntaje = 0;
      if (categorias.some((clave) => categoria === clave)) puntaje += 40;
      else if (categorias.some((clave) => categoria.includes(clave))) puntaje += 24;
      if (palabras.some((palabra) => nombre.includes(palabra))) puntaje += 20;
      if (tags.some((tag) => tag.includes("regalo"))) puntaje += 8;
      if (tags.some((tag) => tag.includes("oferta"))) puntaje += 4;
      return { producto, puntaje };
    })
    .filter((fila) => fila.puntaje > 0)
    .sort(
      (a, b) =>
        b.puntaje - a.puntaje ||
        preciosProducto(a.producto).contadoVigente -
          preciosProducto(b.producto).contadoVigente,
    )
    .map((fila) => fila.producto);
}

/** Etiquetas inequívocas para los dos extremos del recorrido de ocasión. */
export const TEXTO_VOLVER_CATALOGO_PRINCIPAL =
  "← Volver al catálogo principal";

export function textoVerTodosOcasion(
  etiqueta: string,
  total: number,
): string {
  const nombre = String(etiqueta ?? "").trim() || "la ocasión";
  const cantidad = Math.max(0, Math.trunc(Number(total) || 0));
  return `Ver todos los de ${nombre} (${cantidad})`;
}

/**
 * ¿Este producto forma parte del grupo real de la ocasión? Usa la misma
 * afinidad que la vidriera y respeta stock. Sin ocasión activa, nunca aplica.
 */
export function productoPerteneceAOcasion(
  producto: ProductoCatalogo,
  ocasion: OcasionEstacional | null,
): boolean {
  return Boolean(ocasion) && productosDeOcasion([producto], ocasion).length > 0;
}

/**
 * El bloque contenedor sólo se muestra sin filtros/búsqueda manual y con
 * productos reales. Es la regla compartida por la UI y los tests.
 */
export function debeMostrarGrupoOcasion(datos: {
  hayFiltroManual: boolean;
  hayOcasion: boolean;
  cantidad: number;
}): boolean {
  return !datos.hayFiltroManual && datos.hayOcasion && datos.cantidad > 0;
}

/**
 * Arma el bloque de la ocasión y deja el resto intacto. Sólo separa; no
 * elimina productos ni altera stock.
 */
export function agruparProductosOcasion(
  productos: readonly ProductoCatalogo[],
  ocasion: OcasionEstacional | null,
): { grupo: ProductoCatalogo[]; resto: ProductoCatalogo[] } {
  const grupo = productosDeOcasion(productos, ocasion);
  const ids = new Set(grupo.map((producto) => producto.id));
  return {
    grupo,
    resto: productos.filter((producto) => !ids.has(producto.id)),
  };
}

/**
 * Productos reales que encajan con la ocasión. Si no hay coincidencias, el
 * bloque debe ocultarse (no se rellena con productos arbitrarios).
 */
export function productosParaOcasion(
  productos: readonly ProductoCatalogo[],
  ocasion: OcasionEstacional | null,
  actualId?: string | null,
  limite = 4,
  excluir: readonly string[] = [],
): ProductoCatalogo[] {
  const tope = Number.isFinite(limite) && limite > 0 ? Math.trunc(limite) : 4;
  const excluidos = new Set([actualId ?? "", ...excluir]);
  return productosDeOcasion(productos, ocasion, [...excluidos]).slice(0, tope);
}
