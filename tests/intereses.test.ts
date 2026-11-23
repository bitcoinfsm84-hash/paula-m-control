import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CLAVE_INTERESES,
  borrarIntereses,
  coincideInteres,
  filtrarPorIntereses,
  guardarIntereses,
  interesesVaciosDe,
  leerIntereses,
  normalizarIntereses,
  type AlmacenIntereses,
} from "../src/components/catalogo/intereses.ts";

/**
 * P4 — intereses opcionales del comprador (sólo en el dispositivo).
 */

function almacenFalso(): AlmacenIntereses & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
    removeItem: (clave) => {
      datos.delete(clave);
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Normalización                                                              */
/* -------------------------------------------------------------------------- */

test("normalizarIntereses tolera basura y devuelve vacío", () => {
  assert.deepEqual(normalizarIntereses(null), {
    categorias: [],
    intenciones: [],
    texto: "",
    actualizadoEn: null,
  });
  assert.deepEqual(normalizarIntereses("no-es-objeto"), {
    categorias: [],
    intenciones: [],
    texto: "",
    actualizadoEn: null,
  });
  assert.deepEqual(normalizarIntereses({ categorias: "no-array", texto: 123 }), {
    categorias: [],
    intenciones: [],
    texto: "123",
    actualizadoEn: null,
  });
});

test("normalizarIntereses deduplica, sanea y aplica topes", () => {
  const limpios = normalizarIntereses({
    categorias: [
      "  Accesorios ",
      "accesorios", // duplicada sin acentos/mayúsculas
      "Calzado",
      "",
      "<script>",
      "x".repeat(80),
    ],
    texto: "  Busco   un regalo <b>lindo</b>\u0000  ",
  });

  assert.deepEqual(limpios.categorias.slice(0, 3), [
    "Accesorios",
    "Calzado",
    "script",
  ]);
  assert.equal(limpios.categorias.length, 4);
  assert.equal(limpios.categorias[3]?.length, 40);
  assert.doesNotMatch(limpios.texto, /[<>]/);
  assert.doesNotMatch(limpios.texto, /[\u0000-\u001f]/);
  assert.match(limpios.texto, /regalo b lindo/);

  const muchas = normalizarIntereses({
    categorias: Array.from({ length: 15 }, (_, i) => `Cat ${i}`),
  });
  assert.equal(muchas.categorias.length, 10);
});

test("el texto se recorta a 200 caracteres", () => {
  const limpios = normalizarIntereses({ texto: "y".repeat(500) });
  assert.equal(limpios.texto.length, 200);
});

/* -------------------------------------------------------------------------- */
/* Persistencia                                                               */
/* -------------------------------------------------------------------------- */

test("guardar, leer y borrar intereses", () => {
  const almacen = almacenFalso();
  const guardados = guardarIntereses(
    { categorias: ["Accesorios"], texto: "un regalo" },
    almacen,
  );

  assert.deepEqual(guardados.categorias, ["Accesorios"]);
  assert.match(guardados.actualizadoEn ?? "", /^\d{4}-\d{2}-\d{2}T/);

  const leidos = leerIntereses(almacen);
  assert.deepEqual(leidos.categorias, ["Accesorios"]);
  assert.equal(leidos.texto, "un regalo");

  borrarIntereses(almacen);
  assert.deepEqual(leerIntereses(almacen).categorias, []);
  assert.equal(almacen.datos.has(CLAVE_INTERESES), false);
});

test("guarda y limpia las intenciones rápidas del dispositivo", () => {
  const almacen = almacenFalso();
  guardarIntereses({ categorias: [], intenciones: ["para-regalar"], texto: "" }, almacen);
  assert.deepEqual(leerIntereses(almacen).intenciones, ["para-regalar"]);
  borrarIntereses(almacen);
  assert.deepEqual(leerIntereses(almacen).intenciones, []);
});

test("acepta los chips de perfil y contexto opcionales", () => {
  const almacen = almacenFalso();
  guardarIntereses(
    {
      categorias: [],
      intenciones: ["estilo-masculino", "en-pareja", "inventado"],
      texto: "",
    },
    almacen,
  );
  assert.deepEqual(leerIntereses(almacen).intenciones, [
    "estilo-masculino",
    "en-pareja",
  ]);
});
test("un JSON roto no rompe la lectura", () => {
  const almacen = almacenFalso();
  almacen.setItem(CLAVE_INTERESES, "{roto");
  assert.deepEqual(leerIntereses(almacen).categorias, []);
});

test("sin navegador no hay intereses (no rompe)", () => {
  // En node no existe `window`: lectura vacía y guardado silencioso.
  assert.deepEqual(leerIntereses(), {
    categorias: [],
    intenciones: [],
    texto: "",
    actualizadoEn: null,
  });
  guardarIntereses({ categorias: ["Accesorios"] });
});

/* -------------------------------------------------------------------------- */
/* Filtro por interés                                                         */
/* -------------------------------------------------------------------------- */

test("coincideInteres compara sin acentos ni mayúsculas", () => {
  assert.equal(
    coincideInteres({ categoria: "Accesorios" }, { categorias: ["accesorios"] }),
    true,
  );
  assert.equal(
    coincideInteres({ categoria: "Diseño" }, { categorias: ["diseno"] }),
    true,
  );
  assert.equal(
    coincideInteres({ categoria: "Calzado" }, { categorias: ["Accesorios"] }),
    false,
  );
  // Sin categorías no hay filtro.
  assert.equal(coincideInteres({ categoria: "Calzado" }, { categorias: [] }), false);
});

test("filtrarPorIntereses devuelve todo si no hay categorías", () => {
  const productos = [
    { id: "1", categoria: "Accesorios" },
    { id: "2", categoria: "Calzado" },
    { id: "3", categoria: "accesorios" },
  ];

  assert.equal(filtrarPorIntereses(productos, { categorias: [] }).length, 3);
  assert.deepEqual(
    filtrarPorIntereses(productos, { categorias: ["Accesorios"] }).map((p) => p.id),
    ["1", "3"],
  );
});

test("interesesVaciosDe distingue vacío de cargado", () => {
  assert.equal(interesesVaciosDe({ categorias: [], intenciones: [], texto: "", actualizadoEn: null }), true);
  assert.equal(
    interesesVaciosDe({ categorias: ["Accesorios"], intenciones: [], texto: "", actualizadoEn: null }),
    false,
  );
});
