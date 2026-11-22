import { test } from "node:test";
import assert from "node:assert/strict";

import {
  parseTesteo,
  sanitizarMensajeTesteo,
  validarMensajeTesteo,
} from "../src/lib/testeos.ts";

const ITEM = {
  producto_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  nombre: "Aritos",
  imagen_url: null,
  imagenes: [],
  etiquetas: ["Oferta"],
  corazones: 2,
  fuegos: 1,
  compartidos: 0,
  mensajes: 3,
};

test("parseTesteo normaliza items y descarta filas inválidas", () => {
  const testeo = parseTesteo({
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    pregunta: "¿Cuál te gusta?",
    items: [ITEM, { nombre: "sin id" }, null],
  });

  assert.ok(testeo);
  assert.equal(testeo?.items.length, 1);
  assert.deepEqual(testeo?.items[0], {
    productoId: ITEM.producto_id,
    nombre: "Aritos",
    imagenUrl: null,
    imagenes: [],
    etiquetas: ["Oferta"],
    corazones: 2,
    fuegos: 1,
    compartidos: 0,
    mensajes: 3,
  });
});

test("parseTesteo no inventa un testeo sin items o sin pregunta", () => {
  assert.equal(parseTesteo(null), null);
  assert.equal(parseTesteo({ id: "x", pregunta: "Hola", items: [] }), null);
  assert.equal(parseTesteo({ id: "x", items: [ITEM] }), null);
});

test("los mensajes se guardan como texto plano y con tope de 140", () => {
  assert.equal(
    sanitizarMensajeTesteo("<b>Hola</b>   quiero <script>alert(1)</script> este"),
    "Hola quiero alert(1) este",
  );
  assert.equal(sanitizarMensajeTesteo("  hola\n\nmundo  "), "hola mundo");
  assert.deepEqual(validarMensajeTesteo("   "), {
    ok: false,
    error: "Escribí un mensaje.",
  });
  assert.deepEqual(validarMensajeTesteo("x".repeat(141)), {
    ok: false,
    error: "El mensaje no puede superar 140 caracteres.",
  });
  assert.deepEqual(validarMensajeTesteo("Quiero el negro"), {
    ok: true,
    texto: "Quiero el negro",
  });
});
