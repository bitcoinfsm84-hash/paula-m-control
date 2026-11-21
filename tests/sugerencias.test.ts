import { test } from "node:test";
import assert from "node:assert/strict";

import {
  COOLDOWN_SUGERENCIA_MS,
  puedeMostrarSugerencia,
  sugerenciasDe,
} from "../src/components/catalogo/sugerencias.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

/**
 * P5c-bis — motor puro de micro-sugerencias.
 */

function producto(extra: Partial<ProductoCatalogo> = {}): ProductoCatalogo {
  return {
    id: Math.random().toString(36).slice(2),
    nombre: "Aritos",
    categoria: "Accesorios",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

const VERANO = new Date(2026, 0, 15); // enero
const INVIERNO = new Date(2026, 6, 15); // julio
const OTONO = new Date(2026, 3, 15); // abril

/* -------------------------------------------------------------------------- */
/* Reglas                                                                     */
/* -------------------------------------------------------------------------- */

test("con producto abierto sugiere un relacionado de la misma categoría", () => {
  const actual = producto({ id: "actual", nombre: "Aritos", categoria: "Accesorios" });
  const otro = producto({ id: "otro", nombre: "Pulsera", categoria: "Accesorios" });
  const ajeno = producto({ id: "ajeno", nombre: "Zapatilla", categoria: "Calzado" });

  const sugerencia = sugerenciasDe({
    productos: [actual, otro, ajeno],
    productoActual: actual,
    ahora: OTONO,
  });

  assert.equal(sugerencia?.tipo, "relacionado");
  assert.equal(sugerencia?.id, "rel:otro");
  assert.equal(sugerencia?.texto, "¿Ya viste Pulsera?");
  assert.equal(sugerencia?.productoId, "otro");
});

test("sin relacionado cae a la etiqueta temporada con stock ≤ 3", () => {
  const sugerencia = sugerenciasDe({
    productos: [
      producto({ id: "t1", nombre: "Buzo", categoria: "Ropa", etiquetas: ["temporada"], stock_actual: 2 }),
      producto({ id: "t2", nombre: "Campera", categoria: "Ropa", etiquetas: ["temporada"], stock_actual: 4 }),
    ],
    ahora: OTONO,
  });

  assert.equal(sugerencia?.tipo, "temporada");
  assert.equal(sugerencia?.id, "temp:t1");
  assert.equal(sugerencia?.texto, "Último Ropa de esta temporada");
});

test("con intereses guardados sugiere una categoría que le gusta", () => {
  const sugerencia = sugerenciasDe({
    productos: [
      producto({ id: "c1", nombre: "Zapatilla", categoria: "Calzado" }),
      producto({ id: "c2", nombre: "Aritos", categoria: "Accesorios" }),
    ],
    intereses: { categorias: ["Accesorios"] },
    ahora: OTONO,
  });

  assert.equal(sugerencia?.tipo, "interes");
  assert.equal(sugerencia?.texto, "¿Seguís buscando Accesorios?");
  assert.equal(sugerencia?.categoria, "Accesorios");
});

test("regla estacional por mes cuando no hay nada más específico", () => {
  const productos = [producto({ id: "p1", categoria: "Calzado" })];

  assert.equal(
    sugerenciasDe({ productos, ahora: VERANO })?.texto,
    "¿Ya estás preparado para este verano?",
  );
  assert.equal(
    sugerenciasDe({ productos, ahora: INVIERNO })?.texto,
    "¿Ya tenés lo que necesitás para este invierno?",
  );
  // Abril no es verano ni invierno: sin sugerencia.
  assert.equal(sugerenciasDe({ productos, ahora: OTONO }), null);
});

test("sin productos disponibles no sugiere nada", () => {
  assert.equal(
    sugerenciasDe({
      productos: [producto({ stock_actual: 0 })],
      ahora: VERANO,
    }),
    null,
  );
});

test("prioridad: relacionado > temporada > interés > estacional", () => {
  const actual = producto({ id: "actual", nombre: "Aritos", categoria: "Accesorios" });
  const relacionado = producto({
    id: "rel",
    nombre: "Pulsera",
    categoria: "Accesorios",
  });
  const temporada = producto({
    id: "temp",
    nombre: "Buzo",
    categoria: "Ropa",
    etiquetas: ["temporada"],
    stock_actual: 1,
  });

  const sugerencia = sugerenciasDe({
    productos: [actual, relacionado, temporada],
    productoActual: actual,
    intereses: { categorias: ["Ropa"] },
    ahora: VERANO,
  });

  assert.equal(sugerencia?.tipo, "relacionado");
  assert.equal(sugerencia?.id, "rel:rel");
});

test("un solo candidato aunque haya varias reglas disponibles", () => {
  const sugerencia = sugerenciasDe({
    productos: [
      producto({ id: "a", categoria: "Ropa", etiquetas: ["temporada"], stock_actual: 1 }),
      producto({ id: "b", categoria: "Calzado" }),
    ],
    intereses: { categorias: ["Calzado"] },
    ahora: VERANO,
  });
  assert.ok(sugerencia);
  assert.equal(typeof sugerencia?.texto, "string");
});

/* -------------------------------------------------------------------------- */
/* Freno de frecuencia                                                       */
/* -------------------------------------------------------------------------- */

test("el freno bloquea ids ya vistos en la sesión y respeta el cooldown", () => {
  const ahora = 1_700_000_000_000;

  assert.equal(puedeMostrarSugerencia("rel:1", null, [], ahora), true);
  assert.equal(puedeMostrarSugerencia("rel:1", null, ["rel:1"], ahora), false);
  // Dentro del cooldown.
  assert.equal(
    puedeMostrarSugerencia("rel:1", ahora - 1000, [], ahora),
    false,
  );
  // Pasado el cooldown.
  assert.equal(
    puedeMostrarSugerencia("rel:1", ahora - COOLDOWN_SUGERENCIA_MS - 1, [], ahora),
    true,
  );
  // Id vacío nunca.
  assert.equal(puedeMostrarSugerencia("", null, [], ahora), false);
});
