import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_ITEMS_CARRITO,
  ajustarCantidad,
  agregarAlCarrito,
  alternarFavorito,
  hayPlanEnCarrito,
  leerFavoritos,
  mensajeConsultaCatalogo,
  normalizarFavoritos,
  quitarDelCarrito,
  restarUnaUnidad,
  relacionadosDe,
  resumenCarrito,
  textoEscasez,
  validarConsulta,
  type ItemCarrito,
} from "../src/components/catalogo/carrito.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

/**
 * Fase 51 — E3/E4: carrito, consulta obligatoria, escasez, relacionados y
 * favoritos del catálogo público. Sin navegador: todo puro.
 */

function producto(extra: Partial<ProductoCatalogo> = {}): ProductoCatalogo {
  return {
    id: "p-1",
    nombre: "Aritos",
    categoria: "Accesorios",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

/* -------------------------------------------------------------------------- */
/* Carrito                                                                    */
/* -------------------------------------------------------------------------- */

test("agregar suma cantidades y respeta el stock", () => {
  const p = producto({ stock_actual: 3 });
  let items = agregarAlCarrito([], p);
  assert.equal(items[0]?.cantidad, 1);

  items = agregarAlCarrito(items, p);
  assert.equal(items[0]?.cantidad, 2);

  items = agregarAlCarrito(items, p);
  items = agregarAlCarrito(items, p); // 4 > stock 3
  assert.equal(items[0]?.cantidad, 3);
});

test("no agrega productos sin stock ni supera el tope de ítems", () => {
  assert.deepEqual(agregarAlCarrito([], producto({ stock_actual: 0 })), []);

  let items: ItemCarrito[] = [];
  for (let i = 0; i < MAX_ITEMS_CARRITO + 3; i += 1) {
    items = agregarAlCarrito(items, producto({ id: `p-${i}`, nombre: `P${i}` }));
  }
  assert.equal(items.length, MAX_ITEMS_CARRITO);
});

test("ajustarCantidad recorta al stock y nunca baja de 1", () => {
  const p = producto({ stock_actual: 4 });
  const items = agregarAlCarrito([], p);

  assert.equal(ajustarCantidad(items, p.id, 10)[0]?.cantidad, 4);
  assert.equal(ajustarCantidad(items, p.id, 0)[0]?.cantidad, 1);
  assert.equal(ajustarCantidad(items, p.id, -5)[0]?.cantidad, 1);
  // Id inexistente: lista igual.
  assert.deepEqual(ajustarCantidad(items, "otro", 2), items);
});

test("quitarDelCarrito saca el producto", () => {
  const items = agregarAlCarrito([], producto());
  assert.deepEqual(quitarDelCarrito(items, "p-1"), []);
});

test("restarUnaUnidad descuenta y quita al llegar a cero", () => {
  const p = producto({ stock_actual: 3 });
  let items = agregarAlCarrito([], p, 2);
  items = restarUnaUnidad(items, p.id);
  assert.equal(items[0]?.cantidad, 1);
  items = restarUnaUnidad(items, p.id);
  assert.deepEqual(items, []);
  // Un id inexistente no rompe la consulta.
  assert.deepEqual(restarUnaUnidad([], "otro"), []);
});

test("resumenCarrito suma unidades y usa el precio vigente (oferta)", () => {
  const conOferta = producto({
    id: "p-1",
    precio_venta: 1000,
    precio_oferta: 800,
    stock_actual: 10,
  });
  const otro = producto({ id: "p-2", nombre: "Zapatillas", precio_venta: 5000 });

  const items = agregarAlCarrito(
    agregarAlCarrito([], conOferta),
    otro,
  );
  const conCantidad = ajustarCantidad(items, "p-1", 3);

  const resumen = resumenCarrito(conCantidad);
  assert.equal(resumen.items, 2);
  assert.equal(resumen.unidades, 4);
  // 3 × 800 (oferta) + 1 × 5000
  assert.equal(resumen.total, 7400);
});

/* -------------------------------------------------------------------------- */
/* Consulta obligatoria                                                       */
/* -------------------------------------------------------------------------- */

test("validarConsulta es opcional, respeta máximo y limpia control", () => {
  // Ahora el texto de consulta es opcional, sin mínimo requerido
  const vacio = validarConsulta("");
  assert.equal(vacio.ok, true);
  if (vacio.ok) {
    assert.equal(vacio.texto, "");
  }
  assert.equal(validarConsulta("corto").ok, true);
  assert.equal(validarConsulta("¿Hacen envíos?").ok, true);

  const largo = validarConsulta("x".repeat(501));
  assert.equal(largo.ok, false);

  const conControl = validarConsulta("Hola\u0000, ¿tienen talle M?");
  assert.equal(conControl.ok, true);
  if (conControl.ok) {
    assert.doesNotMatch(conControl.texto, /\u0000/);
    assert.match(conControl.texto, /talle M/);
  }

  // Los saltos de línea se respetan (no se colapsan a espacio).
  const multilinea = validarConsulta("Primera línea\nSegunda línea");
  assert.equal(multilinea.ok, true);
  if (multilinea.ok) assert.match(multilinea.texto, /\n/);
});

/* -------------------------------------------------------------------------- */
/* Mensaje estructurado                                                       */
/* -------------------------------------------------------------------------- */

test("mensajeConsultaCatalogo arma saludo, ítems, total, consulta y link", () => {
  const items = ajustarCantidad(
    agregarAlCarrito(
      [],
      producto({
        id: "p-1",
        nombre: "Aritos",
        precio_venta: 10000,
        precio_cuotas: 30000,
        cantidad_cuotas: 3,
        stock_actual: 10,
      }),
    ),
    "p-1",
    2,
  );

  const mensaje = mensajeConsultaCatalogo({
    items,
    consulta: "¿Hacen envío a Rosario?",
    negocio: { nombre_negocio: "Paula M Control", slug: "paula-m-control" },
    vendedor: { nombre: "Lucía" },
    modalidad: "cuotas",
    urlVenta: "https://app/ventas/nueva?items=p-1:2",
  });

  assert.match(mensaje, /^¡Hola Lucía!/);
  assert.match(mensaje, /• 2 × Aritos — \$/);
  assert.match(mensaje, /\(3 x \$/);
  assert.match(mensaje, /Modalidad: En cuotas/);
  assert.match(mensaje, /Total en cuotas: \$/);
  assert.match(mensaje, /Mi consulta: «¿Hacen envío a Rosario\?»/);
  assert.match(mensaje, /Para cargar la venta:/);
});

test("sin vendedora saluda al negocio y sin consulta no inventa el bloque", () => {
  const items = agregarAlCarrito([], producto());
  const mensaje = mensajeConsultaCatalogo({
    items,
    consulta: "",
    negocio: { nombre_negocio: "Paula M Control", slug: "paula-m-control" },
    url: "",
  });

  assert.match(mensaje, /^¡Hola Paula M Control!/);
  assert.doesNotMatch(mensaje, /Mi consulta/);
});

test("la consulta agrega la referencia interna de la empleada", () => {
  const items = agregarAlCarrito([], producto());
  const mensaje = mensajeConsultaCatalogo({
    items,
    consulta: "¿Hacen envíos?",
    negocio: { nombre_negocio: "Paula M Control", slug: "paula-m-control" },
    referenciaInterna: "Lucía",
    url: "https://app/catalogo/paula-m-control",
  });

  assert.match(mensaje, /\nLink de: Lucía/);
  // No saluda a la empleada: el mensaje va al negocio.
  assert.match(mensaje, /^¡Hola Paula M Control!/);
});

test("la consulta en contado no muestra el bloque de cuotas", () => {
  const items = agregarAlCarrito(
    [],
    producto({ id: "p-1", nombre: "Aritos", precio_venta: 1000, stock_actual: 10 }),
  );
  const mensaje = mensajeConsultaCatalogo({
    items,
    consulta: "¿Tienen envío?",
    negocio: { nombre_negocio: "Paula M Control", slug: "paula-m-control" },
    url: "",
  });

  assert.match(mensaje, /Modalidad: Contado/);
  assert.match(mensaje, /Total \(contado\): \$/);
  assert.doesNotMatch(mensaje, /en cuotas/);
});

/* -------------------------------------------------------------------------- */
/* P3 — modalidad contado / cuotas                                            */
/* -------------------------------------------------------------------------- */

test("resumenCarrito calcula ambos totales y marca si hay plan", () => {
  const conPlan = producto({
    id: "p-1",
    nombre: "Aritos",
    precio_venta: 1000,
    precio_cuotas: 3000,
    cantidad_cuotas: 3,
    stock_actual: 10,
  });
  const sinPlan = producto({ id: "p-2", nombre: "Zapatillas", precio_venta: 5000 });

  const items = ajustarCantidad(
    agregarAlCarrito(agregarAlCarrito([], conPlan), sinPlan),
    "p-1",
    2,
  );

  const contado = resumenCarrito(items, "contado");
  assert.equal(contado.totalContado, 7000);
  // 2 × 3000 (plan) + 1 × 5000 (sin plan usa contado).
  assert.equal(contado.totalCuotas, 11000);
  assert.equal(contado.total, 7000);
  assert.equal(contado.conPlan, true);

  const cuotas = resumenCarrito(items, "cuotas");
  assert.equal(cuotas.total, 11000);

  // Sin plan en el carrito, "cuotas" cae a contado.
  const soloContado = resumenCarrito(
    agregarAlCarrito([], sinPlan),
    "cuotas",
  );
  assert.equal(soloContado.conPlan, false);
  assert.equal(soloContado.total, 5000);
});

test("hayPlanEnCarrito detecta productos con plan", () => {
  assert.equal(hayPlanEnCarrito([]), false);
  assert.equal(
    hayPlanEnCarrito([{ producto: producto({ precio_cuotas: null }), cantidad: 1 }]),
    false,
  );
  assert.equal(
    hayPlanEnCarrito([{ producto: producto({ precio_cuotas: 3000 }), cantidad: 1 }]),
    true,
  );
});

/* -------------------------------------------------------------------------- */
/* Escasez                                                                    */
/* -------------------------------------------------------------------------- */

test("textoEscasez solo avisa con stock real de 1 a 3", () => {
  assert.equal(textoEscasez(0), null);
  assert.equal(textoEscasez(1), "¡Última unidad!");
  assert.equal(textoEscasez(2), "¡Quedan 2!");
  assert.equal(textoEscasez(3), "¡Quedan 3!");
  assert.equal(textoEscasez(4), null);
  assert.equal(textoEscasez(Number.NaN), null);
});

/* -------------------------------------------------------------------------- */
/* Relacionados                                                               */
/* -------------------------------------------------------------------------- */

test("relacionadosDe elige la misma categoría, con stock y sin el actual", () => {
  const actual = producto({ id: "actual", categoria: "Accesorios" });
  const productos = [
    actual,
    producto({ id: "a", categoria: "Accesorios", precio_venta: 2000, stock_actual: 3 }),
    producto({ id: "b", categoria: "accesorios", precio_venta: 500, stock_actual: 1 }),
    producto({ id: "c", categoria: "Accesorios", precio_venta: 100, stock_actual: 0 }),
    producto({ id: "d", categoria: "Calzado", precio_venta: 300 }),
  ];

  const relacionados = relacionadosDe(productos, actual);
  assert.deepEqual(
    relacionados.map((fila) => fila.id),
    ["b", "a"],
  );

  // Límite.
  assert.equal(relacionadosDe(productos, actual, 1).length, 1);
  // Sin categoría no hay contexto.
  assert.deepEqual(relacionadosDe(productos, producto({ categoria: "" })), []);
});

/* -------------------------------------------------------------------------- */
/* Favoritos                                                                  */
/* -------------------------------------------------------------------------- */

test("normalizarFavoritos deduplica, filtra y acota", () => {
  assert.deepEqual(normalizarFavoritos([]), []);
  assert.deepEqual(normalizarFavoritos("no-es-array"), []);
  assert.deepEqual(normalizarFavoritos(["a", "a", " b ", "", null, 3]), ["a", "b"]);
  assert.deepEqual(
    normalizarFavoritos(["x".repeat(101)]),
    [],
  );

  const muchos = normalizarFavoritos(
    Array.from({ length: 80 }, (_, i) => `p-${i}`),
  );
  assert.equal(muchos.length, 50);
});

test("alternarFavorito agrega y quita", () => {
  assert.deepEqual(alternarFavorito([], "a"), ["a"]);
  assert.deepEqual(alternarFavorito(["a", "b"], "a"), ["b"]);
  assert.deepEqual(alternarFavorito(["a"], ""), ["a"]);
});

test("sin navegador no hay favoritos persistidos", () => {
  // En node no existe `window`: se devuelve vacío sin romper.
  assert.deepEqual(leerFavoritos(), []);
});
