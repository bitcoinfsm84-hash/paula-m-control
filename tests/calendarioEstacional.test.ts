import { test } from "node:test";
import assert from "node:assert/strict";

import {
  agruparProductosOcasion,
  calendarioEstacional,
  CAIDA_FESTIVA_POINTER_EVENTS,
  CAIDA_FESTIVA_REDUCED_MOTION,
  CAIDA_FESTIVA_Z_INDEX,
  PARTICULAS_CAIDA_FESTIVA,
  seleccionarSimbolosCaida,
  debeMostrarCaidaFestiva,
  debeMostrarGrupoOcasion,
  descripcionAdornoOcasion,
  motivoOcasion,
  ocasionActiva,
  productoPerteneceAOcasion,
  productosDeOcasion,
  productosParaOcasion,
  simbolosCaidaOcasion,
  TEXTO_VOLVER_CATALOGO_PRINCIPAL,
  textoVerTodosOcasion,
} from "../src/lib/calendarioEstacional.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

function producto(extra: Partial<ProductoCatalogo>): ProductoCatalogo {
  return {
    id: "p",
    nombre: "Producto",
    categoria: "Accesorios",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

test("calcula las fechas fijas y móviles de 2026", () => {
  const eventos = calendarioEstacional(2026);
  const porId = Object.fromEntries(eventos.map((evento) => [evento.id, evento.fecha]));

  assert.equal(porId["dia-madre"], "2026-10-18");
  assert.equal(porId["dia-padre"], "2026-06-21");
  assert.equal(porId["dia-nino"], "2026-08-16");
  assert.equal(porId["fin-de-anio"], "2026-12-31");
  assert.equal(porId.navidad, "2026-12-25");
  assert.equal(porId.reyes, "2026-01-06");
});

test("la ventana de 40 días se abre y cierra en los límites", () => {
  // Madre: 18/10/2026; inicio 08/09.
  assert.equal(ocasionActiva("2026-09-07")?.id ?? null, null);
  assert.equal(ocasionActiva("2026-09-08")?.id, "dia-madre");
  assert.equal(ocasionActiva("2026-10-18")?.id, "dia-madre");
  assert.equal(ocasionActiva("2026-10-19"), null);

  // Navidad: 25/12; inicio 15/11.
  assert.equal(ocasionActiva("2026-11-14"), null);
  assert.equal(ocasionActiva("2026-11-15")?.id, "navidad");
  assert.equal(ocasionActiva("2026-11-22")?.id, "navidad");
  assert.equal(ocasionActiva("2026-12-25")?.id, "navidad");
  assert.equal(ocasionActiva("2026-12-26")?.id, "fin-de-anio");
  assert.equal(ocasionActiva("2027-01-01")?.id, "reyes");
  assert.equal(ocasionActiva("2027-01-07"), null);
});

test("Navidad, fin de año y Reyes se ordenan por cercanía", () => {
  assert.equal(ocasionActiva("2026-11-22")?.etiqueta, "Navidad");
  assert.equal(ocasionActiva("2026-12-26")?.etiqueta, "Fin de año");
  assert.equal(ocasionActiva("2027-01-01")?.etiqueta, "Reyes Magos");
});

test("la ventana es configurable y el fallback queda limpio", () => {
  assert.equal(ocasionActiva("2026-09-01", 30), null);
  assert.equal(ocasionActiva("2026-09-01", 60)?.id, "dia-madre");
  assert.equal(ocasionActiva("2026-05-01"), null);
});

test("productos para la ocasión respetan stock, actual y exclusiones", () => {
  const ocasion = ocasionActiva("2026-10-01");
  assert.equal(ocasion?.id, "dia-madre");

  const productos = [
    producto({ id: "actual", categoria: "Accesorios" }),
    producto({ id: "perfume", categoria: "Perfumes", etiquetas: ["regalo"] }),
    producto({ id: "sin-stock", categoria: "Perfumes", stock_actual: 0 }),
    producto({ id: "otro", categoria: "Herramientas" }),
  ];

  const resultado = productosParaOcasion(productos, ocasion, "actual", 3);
  const ids = resultado.map((fila) => fila.id);
  assert.equal(ids.includes("actual"), false);
  assert.equal(ids.includes("sin-stock"), false);
  assert.ok(ids.includes("perfume"));
});

test("sin ocasión o sin productos afines devuelve un bloque vacío", () => {
  assert.deepEqual(productosParaOcasion([], null), []);
  assert.deepEqual(
    productosParaOcasion(
      [producto({ id: "herramienta", categoria: "Herramientas" })],
      ocasionActiva("2026-12-01"),
    ),
    [],
  );
});

test("Ver todos devuelve la ocasión completa, sin el tope de la ficha", () => {
  const ocasion = ocasionActiva("2026-11-22");
  assert.equal(ocasion?.id, "navidad");
  const productos = Array.from({ length: 7 }, (_, indice) =>
    producto({
      id: `perfume-${indice}`,
      nombre: `Perfume ${indice}`,
      categoria: "Perfumes",
    }),
  );
  const todos = productosDeOcasion(productos, ocasion);
  assert.equal(todos.length, 7);
  assert.ok(todos.every((fila) => fila.categoria === "Perfumes"));
});

test("agrupar la ocasión deja el resto intacto y sin duplicados", () => {
  const ocasion = ocasionActiva("2026-11-22");
  const productos = [
    producto({ id: "perfume", categoria: "Perfumes" }),
    producto({ id: "remera", categoria: "Ropa" }),
    producto({ id: "taladro", categoria: "Herramientas" }),
  ];
  const { grupo, resto } = agruparProductosOcasion(productos, ocasion);
  assert.deepEqual(grupo.map((fila) => fila.id), ["perfume", "remera"]);
  assert.deepEqual(resto.map((fila) => fila.id), ["taladro"]);
  assert.equal(grupo.length + resto.length, productos.length);
});

test("un producto pertenece a la ocasión sólo si aplica y está activa", () => {
  const navidad = ocasionActiva("2026-11-22");
  assert.equal(
    productoPerteneceAOcasion(
      producto({ id: "perfume", categoria: "Perfumes" }),
      navidad,
    ),
    true,
  );
  assert.equal(
    productoPerteneceAOcasion(
      producto({ id: "taladro", categoria: "Herramientas" }),
      navidad,
    ),
    false,
  );
  assert.equal(
    productoPerteneceAOcasion(
      producto({ id: "perfume", categoria: "Perfumes" }),
      null,
    ),
    false,
  );
});

test("la insignia se mapea por festividad y tiene fallback sobrio", () => {
  assert.equal(motivoOcasion("navidad"), "regalo");
  assert.match(descripcionAdornoOcasion("regalo"), /regalo/i);
  assert.equal(motivoOcasion("dia-madre"), "madre");
  assert.equal(motivoOcasion("dia-padre"), "padre");
  assert.equal(motivoOcasion("dia-nino"), "nino");
  assert.equal(motivoOcasion("fin-de-anio"), "generico");
});

test("la caída ambiental se activa con la ocasión y se limpia sin ella", () => {
  assert.equal(debeMostrarCaidaFestiva(ocasionActiva("2026-11-22")), true);
  assert.equal(debeMostrarCaidaFestiva(null), false);
  assert.equal(debeMostrarCaidaFestiva(undefined), false);
});

test("la caída varía símbolos por ocasión y no repite motivos", () => {
  const navidad = simbolosCaidaOcasion("navidad");
  assert.ok(navidad.length >= 20);
  assert.ok(navidad.includes("cara-papa-noel"));
  assert.ok(navidad.includes("arbol"));
  assert.ok(navidad.includes("pino"));
  assert.ok(navidad.includes("papa-noel"));
  assert.ok(navidad.includes("reno"));
  assert.ok(navidad.includes("gorro"));
  assert.ok(navidad.includes("regalo"));
  assert.ok(navidad.includes("regalos"));
  assert.ok(navidad.includes("muneco-nieve"));
  assert.ok(navidad.includes("copo"));
  assert.ok(navidad.includes("caramelo"));
  assert.ok(navidad.includes("bota"));
  assert.ok(navidad.includes("galletita"));
  assert.ok(navidad.includes("taza"));
  assert.ok(navidad.includes("trineo"));
  assert.ok(navidad.includes("moño"));
  assert.ok(navidad.includes("manopla"));
  assert.equal(new Set(navidad).size, navidad.length);

  const seleccion = seleccionarSimbolosCaida(
    navidad,
    PARTICULAS_CAIDA_FESTIVA.length,
  );
  assert.ok(seleccion.length >= 7);
  assert.ok(seleccion.length <= 9);
  assert.ok(seleccion.includes("cara-papa-noel"));
  assert.equal(new Set(seleccion).size, seleccion.length);

  const madre = simbolosCaidaOcasion("dia-madre");
  assert.ok(madre.includes("corazon"));
  assert.ok(madre.includes("flor"));
  assert.equal(madre.includes("arbol"), false);

  assert.deepEqual(simbolosCaidaOcasion(null), ["estrella"]);
});

test("la capa de caída es superior y no intercepta eventos", () => {
  assert.equal(CAIDA_FESTIVA_POINTER_EVENTS, "none");
  assert.equal(CAIDA_FESTIVA_REDUCED_MOTION, "none");
  assert.ok(CAIDA_FESTIVA_Z_INDEX > 0);
});

test("el contenedor festivo se oculta con búsqueda o filtro manual", () => {
  assert.equal(
    debeMostrarGrupoOcasion({ hayFiltroManual: false, hayOcasion: true, cantidad: 5 }),
    true,
  );
  assert.equal(
    debeMostrarGrupoOcasion({ hayFiltroManual: true, hayOcasion: true, cantidad: 5 }),
    false,
  );
  assert.equal(
    debeMostrarGrupoOcasion({ hayFiltroManual: false, hayOcasion: false, cantidad: 5 }),
    false,
  );
});

test("los extremos del recorrido de ocasión tienen rótulos claros", () => {
  assert.equal(
    textoVerTodosOcasion("Navidad", 31),
    "Ver todos los de Navidad (31)",
  );
  assert.equal(
    TEXTO_VOLVER_CATALOGO_PRINCIPAL,
    "← Volver al catálogo principal",
  );
});
