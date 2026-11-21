import { test } from "node:test";
import assert from "node:assert/strict";

import {
  dimensionesPlaca,
  envolverTexto,
  nombreArchivoPlaca,
} from "../src/lib/placa.ts";

/**
 * F2 — utilidades puras de la placa (sin DOM).
 */

test("las dimensiones son 1080×1920 y 1080×1080", () => {
  assert.deepEqual(dimensionesPlaca("historia"), { ancho: 1080, alto: 1920 });
  assert.deepEqual(dimensionesPlaca("feed"), { ancho: 1080, alto: 1080 });
  // Formato desconocido cae a historia.
  assert.deepEqual(dimensionesPlaca("otro" as never), { ancho: 1080, alto: 1920 });
});

test("envolverTexto corta por ancho y agrega puntos suspensivos", () => {
  const medir = (texto: string) => texto.length * 10;

  assert.deepEqual(envolverTexto("Aritos de plata", 100, medir, 3), [
    "Aritos de",
    "plata",
  ]);
  // Texto vacío.
  assert.deepEqual(envolverTexto("   ", 100, medir), []);
  // Recorta a maxLineas y marca el corte.
  const lineas = envolverTexto(
    "uno dos tres cuatro cinco seis",
    40,
    medir,
    2,
  );
  assert.equal(lineas.length, 2);
  assert.match(lineas[lineas.length - 1] ?? "", /…$/);
});

test("nombreArchivoPlaca es seguro y conserva el formato", () => {
  assert.equal(
    nombreArchivoPlaca("Aritos de Plata", "historia"),
    "placa-aritos-de-plata-historia.png",
  );
  assert.equal(
    nombreArchivoPlaca("  ¡Oferta!  ", "feed"),
    "placa-oferta-feed.png",
  );
  assert.equal(nombreArchivoPlaca("", "feed"), "placa-catalogo-feed.png");
});
