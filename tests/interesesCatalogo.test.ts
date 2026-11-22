import { test } from "node:test";
import assert from "node:assert/strict";

import {
  OCASIONES_RAPIDAS,
  combinarCategorias,
  expandirIntencion,
  filtrarPorIntencion,
  normalizarIntencion,
} from "../src/lib/interesesCatalogo.ts";

const CATEGORIAS = [
  "Perfumes",
  "Accesorios",
  "Ropa",
  "Calzado",
  "Herramientas",
  "Juguetes",
  "Audio",
  "Tecnología",
  "Hogar",
  "Bazar & Hogar",
];

const PRODUCTOS = [
  { id: "p1", nombre: "Perfume floral", categoria: "Perfumes" },
  { id: "p2", nombre: "Cartera de cuero", categoria: "Accesorios" },
  { id: "p3", nombre: "Taladro inalámbrico", categoria: "Herramientas" },
  { id: "p4", nombre: "Auriculares Bluetooth", categoria: "Audio" },
  { id: "p5", nombre: "Juguete didáctico", categoria: "Juguetes" },
  { id: "p6", nombre: "Buzo de invierno", categoria: "Ropa" },
];

test("normaliza acentos, mayúsculas y signos", () => {
  assert.equal(normalizarIntencion("  DÍA del NIÑO!! "), "dia del nino");
  assert.equal(normalizarIntencion("regalo para mamá"), "regalo para mama");
});

test("Día de la Madre expande categorías afines y no herramientas", () => {
  const expansion = expandirIntencion(
    "regalo día de la madre",
    CATEGORIAS,
    PRODUCTOS,
  );

  assert.equal(expansion.etiqueta, "Día de la Madre");
  assert.ok(expansion.categorias.includes("Perfumes"));
  assert.ok(expansion.categorias.includes("Accesorios"));
  assert.equal(expansion.categorias.includes("Herramientas"), false);
});

test("Día del Padre y Día del Niño detectan categorías reales", () => {
  const padre = expandirIntencion("DÍA DEL PADRE", CATEGORIAS, PRODUCTOS);
  assert.equal(padre.etiqueta, "Día del Padre");
  assert.ok(padre.categorias.includes("Herramientas"));
  assert.ok(padre.categorias.includes("Audio"));
  assert.ok(padre.categorias.includes("Tecnología"));

  const nino = expandirIntencion("dia del nino", CATEGORIAS, PRODUCTOS);
  assert.equal(nino.etiqueta, "Día del Niño");
  assert.ok(nino.categorias.includes("Juguetes"));
  assert.ok(nino.categorias.includes("Audio"));
});

test("otras intenciones: invierno y hogar", () => {
  const invierno = expandirIntencion("abrigo para el invierno", CATEGORIAS, PRODUCTOS);
  assert.equal(invierno.etiqueta, "Invierno / abrigo");
  assert.ok(invierno.categorias.includes("Ropa"));
  assert.ok(invierno.palabrasClave.includes("campera"));

  const hogar = expandirIntencion("algo para la cocina", CATEGORIAS, PRODUCTOS);
  assert.equal(hogar.etiqueta, "Cocina / hogar");
  assert.ok(hogar.categorias.includes("Hogar"));
});

test("el fallback por producto evita categorías inventadas", () => {
  const expansion = expandirIntencion(
    "collar artesanal",
    ["Ropa"],
    [{ nombre: "Collar de regalo", categoria: "Ropa" }],
  );
  assert.deepEqual(expansion.categorias, ["Ropa"]);
});

test("las categorías manuales se combinan con las inferidas sin duplicar", () => {
  assert.deepEqual(
    combinarCategorias(["Herramientas", "Perfumes"], ["Perfumes", "Accesorios"]),
    ["Herramientas", "Perfumes", "Accesorios"],
  );
});

test("filtrarPorIntencion ordena categoría directa antes que palabra y no vacía", () => {
  const resultado = filtrarPorIntencion(PRODUCTOS, {
    categorias: ["Perfumes"],
    palabrasClave: ["taladro"],
  });
  assert.deepEqual(
    resultado.map((producto) => producto.id),
    ["p1", "p3"],
  );

  const sinCoincidencias = filtrarPorIntencion(PRODUCTOS, {
    categorias: ["Categoría inexistente"],
    palabrasClave: ["zzzz"],
  });
  assert.equal(sinCoincidencias.length, PRODUCTOS.length);
});

test("las ocasiones rápidas incluyen cumpleaños, niños y Día de la Madre", () => {
  const etiquetas = OCASIONES_RAPIDAS.map((ocasion) => ocasion.etiqueta);
  assert.ok(etiquetas.includes("Cumpleaños"));
  assert.ok(etiquetas.includes("Ropa de niños"));
  assert.ok(etiquetas.includes("Día de la Madre"));
  assert.ok(OCASIONES_RAPIDAS.every((ocasion) => ocasion.texto.trim().length > 0));
});
test("Navidad y regalo para niño entran por el mismo flujo inteligente", () => {
  const etiquetas = OCASIONES_RAPIDAS.map((ocasion) => ocasion.etiqueta);
  assert.ok(etiquetas.includes("Navidad"));
  assert.ok(etiquetas.includes("Regalo para niño"));

  const navidad = expandirIntencion("Navidad", CATEGORIAS, PRODUCTOS);
  assert.ok(navidad.categorias.includes("Perfumes"));
  assert.equal(navidad.etiqueta, "Regalo");

  const nino = expandirIntencion(
    OCASIONES_RAPIDAS.find((ocasion) => ocasion.etiqueta === "Regalo para niño")
      ?.texto ?? "",
    CATEGORIAS,
    PRODUCTOS,
  );
  assert.ok(nino.categorias.includes("Juguetes"));
});