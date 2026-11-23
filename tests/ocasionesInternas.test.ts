import { test } from "node:test";
import assert from "node:assert/strict";

import {
  calendarioEstacional,
  etiquetaOcasionInterna,
  ocasionesInternasDe,
  productosDeOcasion,
  OCASIONES_INTERNAS,
} from "../src/lib/calendarioEstacional.ts";
import {
  crearOcasionInterna,
  guardarOcasionPersonalizada,
  leerOcasionesPersonalizadas,
  tagOcasionPersonalizada,
  type AlmacenOcasiones,
} from "../src/lib/ocasionesInternas.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

function almacenFalso(): AlmacenOcasiones & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, valor),
    removeItem: (clave) => datos.delete(clave),
  };
}

function producto(extra: Partial<ProductoCatalogo> = {}): ProductoCatalogo {
  return {
    id: Math.random().toString(36).slice(2),
    nombre: "Producto",
    categoria: "Ropa",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

test("conserva y amplía las ocasiones internas prediseñadas", () => {
  assert.equal(OCASIONES_INTERNAS.length, 14);
  for (const id of [
    "navidad",
    "reyes",
    "dia-madre",
    "dia-padre",
    "dia-nino",
    "cumpleanos",
    "san-valentin",
    "dia-mujer",
    "dia-amigo",
    "vuelta-clases",
    "hogar-mudanza",
    "bebe-nacimiento",
    "aniversario",
    "uso-diario",
  ]) {
    assert.ok(OCASIONES_INTERNAS.some((fila) => fila.id === id));
  }
});

test("crea y reutiliza una ocasión personalizada en el dispositivo", () => {
  const almacen = almacenFalso();
  const creada = crearOcasionInterna("Día del Abuelo");
  assert.deepEqual(creada, { id: "dia-del-abuelo", etiqueta: "Día del Abuelo" });
  assert.ok(creada);
  const tag = tagOcasionPersonalizada(creada);
  assert.equal(tag, "ocasion:dia-del-abuelo");
  guardarOcasionPersonalizada(creada, almacen);
  assert.deepEqual(leerOcasionesPersonalizadas(almacen), [creada]);
});

test("la ocasión personalizada también aplica la regla estricta", () => {
  const navidad = calendarioEstacional(2026).find((fila) => fila.id === "navidad")!;
  const personalizada = producto({
    etiquetas: [etiquetaOcasionInterna("dia-del-abuelo")],
  });
  const sinMarcas = producto({ categoria: "Perfumes" });
  assert.deepEqual(
    productosDeOcasion([personalizada, sinMarcas], navidad).map((fila) => fila.id),
    [sinMarcas.id],
  );
});

test("las ocasiones internas se guardan como marca oculta", () => {
  const etiquetas = [
    etiquetaOcasionInterna("navidad"),
    etiquetaOcasionInterna("dia-madre"),
    "oferta",
  ];
  assert.deepEqual(ocasionesInternasDe(etiquetas), ["navidad", "dia-madre"]);
});

test("con marcas internas la ocasión es estricta", () => {
  const navidad = calendarioEstacional(2026).find((fila) => fila.id === "navidad")!;
  const madre = calendarioEstacional(2026).find((fila) => fila.id === "dia-madre")!;
  const soloNavidad = producto({
    etiquetas: [etiquetaOcasionInterna("navidad")],
  });
  const soloMadre = producto({
    etiquetas: [etiquetaOcasionInterna("dia-madre")],
  });

  assert.deepEqual(
    productosDeOcasion([soloNavidad, soloMadre], navidad).map((fila) => fila.id),
    [soloNavidad.id],
  );
  assert.deepEqual(
    productosDeOcasion([soloNavidad, soloMadre], madre).map((fila) => fila.id),
    [soloMadre.id],
  );
});

test("sin marcas internas se conserva el criterio automático", () => {
  const navidad = calendarioEstacional(2026).find((fila) => fila.id === "navidad")!;
  const perfume = producto({ categoria: "Perfumes", etiquetas: [] });
  const ropa = producto({ categoria: "Repuestos", etiquetas: [] });
  assert.deepEqual(
    productosDeOcasion([perfume, ropa], navidad).map((fila) => fila.id),
    [perfume.id],
  );
});
