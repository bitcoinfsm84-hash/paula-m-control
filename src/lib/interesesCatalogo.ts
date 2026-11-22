/**
 * Expansión local de intenciones del catálogo.
 *
 * Es puro y no toca Supabase: toma el texto libre del visitante, lo normaliza
 * sin acentos/mayúsculas y lo cruza contra las categorías y los productos
 * visibles reales del negocio. No inventa stock ni categorías inexistentes.
 */

export interface ProductoIntencion {
  nombre: string;
  categoria: string | null;
}

export interface ExpansionIntencion {
  etiqueta: string | null;
  categorias: string[];
  palabrasClave: string[];
}

interface ReglaIntencion {
  etiqueta: string;
  disparadores: string[];
  categorias: string[];
  palabras: string[];
}

const REGLAS: readonly ReglaIntencion[] = [
  {
    etiqueta: "Día de la Madre",
    disparadores: ["dia de la madre", "dia de la mama", "madre", "mama", "mami", "mujer"],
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
    palabras: [
      "perfume",
      "cartera",
      "pañuelo",
      "aros",
      "reloj",
      "blusa",
      "vestido",
      "zapatilla",
      "mujer",
      "femenino",
    ],
  },
  {
    etiqueta: "Día del Padre",
    disparadores: ["dia del padre", "dia del papa", "padre", "papa", "papi", "hombre"],
    categorias: [
      "Herramientas",
      "Audio",
      "Tecnología",
      "Calzado",
      "Ropa",
      "Perfumes",
      "Accesorios",
    ],
    palabras: [
      "taladro",
      "herramienta",
      "auricular",
      "parlante",
      "reloj",
      "mochila",
      "zapato",
      "hombre",
      "masculino",
    ],
  },
  {
    etiqueta: "Día del Niño",
    disparadores: ["dia del nino", "dia de la nina", "nino", "nina", "ninos", "infantil", "juguete"],
    categorias: ["Juguetes", "Luces", "Audio", "Accesorios", "Ropa", "Calzado"],
    palabras: ["juguete", "juego", "luz", "auricular", "mochila", "infantil", "nino", "nina"],
  },
  {
    etiqueta: "Regalo",
    disparadores: ["regalo", "obsequio", "presente", "sorpresa", "cumple", "navidad"],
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
    palabras: ["regalo", "obsequio", "presente", "sorpresa", "cumpleaños"],
  },
  {
    etiqueta: "Invierno / abrigo",
    disparadores: ["invierno", "abrigo", "frio", "temporada", "otoño", "otono"],
    categorias: ["Ropa", "Calzado", "Accesorios", "Blanquería"],
    palabras: ["invierno", "abrigo", "campera", "buzo", "sweater", "bufanda", "guantes", "frio"],
  },
  {
    etiqueta: "Cocina / hogar",
    disparadores: ["cocina", "hogar", "bazar", "deco", "decoracion", "casa"],
    categorias: ["Bazar & Hogar", "Hogar", "Blanquería", "Cocina"],
    palabras: ["cocina", "hogar", "bazar", "deco", "decoracion", "casa", "vajilla", "olla"],
  },
  {
    etiqueta: "Audio / tecnología",
    disparadores: ["audio", "tecnologia", "tech", "auricular", "parlante"],
    categorias: ["Audio", "Tecnología", "Accesorios"],
    palabras: ["audio", "tecnologia", "auricular", "parlante", "cargador", "reloj"],
  },
];

/** Atajos de ocasiones frecuentes que alimentan la detección inteligente. */
export const OCASIONES_RAPIDAS = [
  { etiqueta: "Cumpleaños", texto: "un regalo de cumpleaños" },
  { etiqueta: "Navidad", texto: "un regalo de Navidad" },
  { etiqueta: "Ropa de niños", texto: "ropa para niños" },
  { etiqueta: "Regalo para niño", texto: "un regalo para niño" },
  { etiqueta: "Día de la Madre", texto: "un regalo para el Día de la Madre" },
  { etiqueta: "Día del Padre", texto: "un regalo para el Día del Padre" },
  { etiqueta: "Casa / deco", texto: "algo para la casa" },
] as const;
const STOPWORDS = new Set([
  "para",
  "por",
  "con",
  "sin",
  "una",
  "unos",
  "unas",
  "los",
  "las",
  "del",
  "que",
  "como",
  "mas",
  "muy",
  "algo",
  "quiero",
  "busco",
  "regalar",
]);

/** Sin acentos, minúsculas, espacios simples y signos normalizados. */
export function normalizarIntencion(texto: string | null | undefined): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function palabrasDe(texto: string): string[] {
  return normalizarIntencion(texto)
    .split(" ")
    .filter((palabra) => palabra.length >= 3 && !STOPWORDS.has(palabra));
}

function claveCategoria(valor: string): string {
  return normalizarIntencion(valor);
}

function coincideCategoria(disponible: string, alias: string): boolean {
  const categoria = claveCategoria(disponible);
  const buscada = claveCategoria(alias);
  if (!categoria || !buscada) return false;
  if (categoria === buscada) return true;
  if (categoria.includes(buscada) || buscada.includes(categoria)) return true;
  const palabrasCategoria = new Set(categoria.split(" "));
  return buscada.split(" ").some((palabra) => palabrasCategoria.has(palabra));
}

function unicos(valores: string[]): string[] {
  const vistos = new Set<string>();
  const salida: string[] = [];
  for (const valor of valores) {
    const clave = claveCategoria(valor);
    if (!clave || vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push(valor);
  }
  return salida;
}

/** Une categorías elegidas a mano con las inferidas, sin duplicar. */
export function combinarCategorias(
  manuales: readonly string[],
  inferidas: readonly string[],
): string[] {
  return unicos([...manuales, ...inferidas]);
}

/**
 * Expande una frase libre contra categorías/productos reales.
 *
 * Si no reconoce una ocasión, igual devuelve palabras clave para intentar un
 * match por nombre. Si no hay coincidencias, el filtro de la vidriera conserva
 * el catálogo completo en lugar de dejar la pantalla vacía.
 */
export function expandirIntencion(
  texto: string | null | undefined,
  categoriasDisponibles: readonly string[] = [],
  productos: readonly ProductoIntencion[] = [],
): ExpansionIntencion {
  const normalizado = normalizarIntencion(texto);
  if (!normalizado) return { etiqueta: null, categorias: [], palabrasClave: [] };

  const reglas = REGLAS.filter((regla) =>
    regla.disparadores.some((disparador) => normalizado.includes(disparador)),
  );

  const aliasCategorias = reglas.flatMap((regla) => regla.categorias);
  const terminosRegla = reglas.flatMap((regla) => regla.palabras);
  const palabrasTexto = palabrasDe(normalizado);
  const palabrasClave = unicos([...terminosRegla, ...palabrasTexto]).slice(0, 24);

  const categorias = unicos(
    categoriasDisponibles.filter((categoria) =>
      aliasCategorias.some((alias) => coincideCategoria(categoria, alias)),
    ),
  );

  // Fallback: si la frase no matchea una categoría exacta, buscar por nombre de
  // producto y quedarse con las categorías reales donde aparece.
  if (categorias.length === 0 && palabrasClave.length > 0) {
    const porProducto = productos
      .filter((producto) => {
        const textoProducto = normalizarIntencion(
          `${producto.nombre} ${producto.categoria ?? ""}`,
        );
        return palabrasClave.some((palabra) => textoProducto.includes(palabra));
      })
      .map((producto) => producto.categoria)
      .filter((categoria): categoria is string => typeof categoria === "string");
    categorias.push(
      ...unicos(
        porProducto.filter((categoria) =>
          categoriasDisponibles.some(
            (disponible) => claveCategoria(disponible) === claveCategoria(categoria),
          ),
        ),
      ),
    );
  }

  return {
    etiqueta: reglas[0]?.etiqueta ?? null,
    categorias: unicos(categorias),
    palabrasClave,
  };
}

/**
 * Filtra y ordena: primero coincidencia de categoría, después nombre que
 * contiene una palabra clave. Si nada coincide, devuelve todo el catálogo para
 * no dejar una pantalla vacía.
 */
export function filtrarPorIntencion<T extends ProductoIntencion>(
  productos: readonly T[],
  seleccion: Pick<ExpansionIntencion, "categorias" | "palabrasClave">,
): T[] {
  const categorias = new Set(
    (seleccion.categorias ?? []).map((categoria) => claveCategoria(categoria)),
  );
  const palabras = (seleccion.palabrasClave ?? []).map((palabra) =>
    normalizarIntencion(palabra),
  );

  if (categorias.size === 0 && palabras.length === 0) return [...productos];

  const puntuados = productos
    .map((producto) => {
      const categoria = claveCategoria(producto.categoria ?? "");
      const nombre = normalizarIntencion(producto.nombre);
      const porCategoria = categorias.has(categoria) ? 3 : 0;
      const porNombre = palabras.some((palabra) => nombre.includes(palabra)) ? 2 : 0;
      const porCategoriaPalabra = palabras.some((palabra) => categoria.includes(palabra))
        ? 1
        : 0;
      return { producto, puntaje: porCategoria + porNombre + porCategoriaPalabra };
    })
    .filter((fila) => fila.puntaje > 0)
    .sort((a, b) => b.puntaje - a.puntaje);

  return puntuados.length > 0
    ? puntuados.map((fila) => fila.producto)
    : [...productos];
}
