import { test } from "node:test";
import assert from "node:assert/strict";

import {
  EVENTO_DEMO_DEFAULT,
  EVENTO_DEMO_DIAS_MAX,
  EVENTO_DEMO_PRODUCTOS_MAX,
  eventoDemoDerivado,
  eventoPublicoDemo,
  leerEventoDemoDePromo,
  normalizarEventoDemo,
  podarEventoDemo,
  productosHuerfanos,
  productosSugeridosParaEvento,
  sumarDias,
  vencimientoEventoDemo,
} from "../src/lib/demoEvento.ts";

const HOY = "2026-11-25";

function producto(id: string, stock: number) {
  return { id, stock_actual: stock };
}

test("sumarDias cruza mes y año sin corrimiento de zona", () => {
  assert.equal(sumarDias("2026-11-25", 10), "2026-12-05");
  assert.equal(sumarDias("2026-12-31", 1), "2027-01-01");
  assert.equal(sumarDias("2026-11-25", 0), "2026-11-25");
  assert.equal(sumarDias("2026-11-25T13:45:00Z", 2), "2026-11-27");
  // Fecha inválida: devuelve el texto tal cual (sin romper).
  assert.equal(sumarDias("no-es-fecha", 3), "no-es-fecha");
});

test("normalizarEventoDemo tolera basura y aplica los topes", () => {
  assert.deepEqual(normalizarEventoDemo(null), EVENTO_DEMO_DEFAULT);

  const raro = normalizarEventoDemo({
    nombre: "  Cyber   Monday  ",
    tipo: "inventado",
    porcentaje: 500,
    diasVigencia: -4,
    mensaje: "x".repeat(400),
    productoIds: ["a", "a", "", "b"],
  });
  assert.equal(raro.nombre, "Cyber Monday");
  assert.equal(raro.tipo, EVENTO_DEMO_DEFAULT.tipo, "tipo inválido cae al default");
  assert.equal(raro.porcentaje, 90, "el % se acota a 90");
  assert.equal(raro.diasVigencia, 1, "la vigencia mínima es 1 día");
  assert.ok(raro.mensaje.length <= 160);
  assert.deepEqual(raro.productoIds, ["a", "b"], "deduplica y descarta vacíos");

  const muchos = normalizarEventoDemo({
    productoIds: Array.from({ length: 30 }, (_, i) => `id-${i}`),
  });
  assert.equal(muchos.productoIds.length, EVENTO_DEMO_PRODUCTOS_MAX);
});

test("leerEventoDemoDePromo sólo acepta un objeto evento", () => {
  assert.equal(leerEventoDemoDePromo(null), null);
  assert.equal(leerEventoDemoDePromo({}), null);
  assert.equal(leerEventoDemoDePromo({ evento: null }), null);
  assert.equal(leerEventoDemoDePromo({ evento: "texto" }), null);
  assert.equal(leerEventoDemoDePromo({ evento: 42 }), null);
  // El relámpago convive sin problema: se ignora.
  assert.equal(leerEventoDemoDePromo({ productoId: "x", descuentoPorcentaje: 15 }), null);

  const config = leerEventoDemoDePromo({
    evento: { nombre: "Liquidación", tipo: "liquidacion", productoIds: ["a"] },
  });
  assert.equal(config?.nombre, "Liquidación");
  assert.equal(config?.tipo, "liquidacion");
  assert.deepEqual(config?.productoIds, ["a"]);
});

test("productosSugeridosParaEvento prioriza stock y no repite", () => {
  const productos = [
    producto("sin-stock-1", 0),
    producto("con-stock-1", 3),
    producto("con-stock-2", 1),
    producto("sin-stock-2", 0),
    producto("con-stock-2", 9), // repetido
  ];

  // Con stock disponible no se promociona un producto agotado.
  assert.deepEqual(productosSugeridosParaEvento(productos, 4), [
    "con-stock-1",
    "con-stock-2",
  ]);

  // Si nada tiene stock, igual devuelve los primeros (el demo no queda vacío).
  assert.deepEqual(
    productosSugeridosParaEvento([producto("a", 0), producto("b", 0)], 2),
    ["a", "b"],
  );
  assert.deepEqual(productosSugeridosParaEvento([], 4), []);
});

test("eventoDemoDerivado usa los productos como IDs por defecto", () => {
  const derivado = eventoDemoDerivado([
    producto("p1", 2),
    producto("p2", 0),
    producto("p3", 5),
    producto("p4", 1),
    producto("p5", 7),
  ]);

  assert.equal(derivado.nombre, EVENTO_DEMO_DEFAULT.nombre);
  assert.equal(derivado.porcentaje, EVENTO_DEMO_DEFAULT.porcentaje);
  assert.deepEqual(derivado.productoIds, ["p1", "p3", "p4", "p5"]);

  // Si la config ya trae IDs, se respetan.
  const conIds = eventoDemoDerivado([producto("p1", 1)], { productoIds: ["p1"] });
  assert.deepEqual(conIds.productoIds, ["p1"]);
});

test("huérfanos: se detectan y se podan", () => {
  const config = normalizarEventoDemo({ productoIds: ["a", "b", "c"] });
  const productos = [producto("a", 1), producto("c", 2)];

  assert.deepEqual(productosHuerfanos(config, productos), ["b"]);
  assert.deepEqual(podarEventoDemo(config, productos).productoIds, ["a", "c"]);
  // Podar no muta la config original.
  assert.deepEqual(config.productoIds, ["a", "b", "c"]);
});

test("vencimientoEventoDemo se calcula desde hoy", () => {
  assert.equal(vencimientoEventoDemo({ diasVigencia: 10 }, HOY), "2026-12-05");
  assert.equal(vencimientoEventoDemo({ diasVigencia: 1 }, HOY), "2026-11-26");
});

test("eventoPublicoDemo usa promo.evento y no congela precios", () => {
  const evento = eventoPublicoDemo(
    {
      promo: {
        evento: {
          nombre: "Black Friday Demo",
          tipo: "black-friday",
          porcentaje: 25,
          diasVigencia: 10,
          mensaje: "Solo por tiempo limitado",
          productoIds: ["p1", "p2"],
        },
      },
      productos: [producto("p1", 5), producto("p2", 0)],
    },
    HOY,
  );

  assert.ok(evento);
  assert.equal(evento.nombre, "Black Friday Demo");
  assert.equal(evento.tipo, "black-friday");
  assert.equal(evento.porcentaje_descuento, 25);
  assert.equal(evento.fecha_inicio, HOY);
  assert.equal(evento.fecha_fin, "2026-12-05");
  assert.equal(evento.slug, "demo");
  assert.deepEqual(evento.productos, [
    { producto_id: "p1", precio_promocional: null },
    { producto_id: "p2", precio_promocional: null },
  ]);
  // El precio se calcula en la tarjeta con el % vigente: nunca queda viejo.
  assert.ok(evento.productos?.every((p) => p.precio_promocional === null));
});

test("eventoPublicoDemo deriva el evento si el borrador no lo tiene", () => {
  const evento = eventoPublicoDemo(
    {
      promo: { productoId: "p1", descuentoPorcentaje: 15 },
      productos: [
        producto("p1", 2),
        producto("p2", 1),
        producto("p3", 0),
        producto("p4", 4),
      ],
    },
    HOY,
  );

  assert.ok(evento);
  assert.equal(evento.nombre, EVENTO_DEMO_DEFAULT.nombre);
  assert.equal(evento.porcentaje_descuento, EVENTO_DEMO_DEFAULT.porcentaje);
  assert.deepEqual(
    evento.productos?.map((p) => p.producto_id),
    ["p1", "p2", "p4"],
  );
});

test("eventoPublicoDemo poda IDs que ya no existen y no inventa bloque", () => {
  const conHuerfanos = eventoPublicoDemo(
    {
      promo: { evento: { productoIds: ["existe", "borrado"] } },
      productos: [producto("existe", 1)],
    },
    HOY,
  );
  assert.deepEqual(
    conHuerfanos?.productos?.map((p) => p.producto_id),
    ["existe"],
  );

  // Sin productos disponibles no hay bloque (antes aparecía "Producto 1111…").
  assert.equal(eventoPublicoDemo({ promo: {}, productos: [] }, HOY), null);
  assert.equal(eventoPublicoDemo(null, HOY), null);
  assert.equal(
    eventoPublicoDemo(
      { promo: { evento: { productoIds: ["fantasma"] } }, productos: [producto("otro", 3)] },
      HOY,
    ),
    null,
  );
});

test("sin porcentaje la insignia no muestra descuento", () => {
  const evento = eventoPublicoDemo(
    {
      promo: { evento: { porcentaje: 0, productoIds: ["p1"] } },
      productos: [producto("p1", 1)],
    },
    HOY,
  );
  assert.equal(evento?.porcentaje_descuento, null);
});

test("la vigencia del demo nunca supera el tope del editor", () => {
  const evento = eventoPublicoDemo(
    {
      promo: { evento: { diasVigencia: 999, productoIds: ["p1"] } },
      productos: [producto("p1", 1)],
    },
    HOY,
  );
  assert.equal(evento?.fecha_fin, sumarDias(HOY, EVENTO_DEMO_DIAS_MAX));
});
