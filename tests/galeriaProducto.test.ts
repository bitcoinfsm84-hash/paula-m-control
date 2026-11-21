import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_FOTOS_PRODUCTO,
  agregarFoto,
  galeriaTieneFotos,
  hacerPrincipal,
  moverFoto,
  normalizarGaleria,
  quitarFoto,
} from "../src/lib/galeriaProducto.ts";

const A = "https://x/a.jpg";
const B = "https://x/b.jpg";
const C = "https://x/c.jpg";

test("normaliza y deja la principal primero", () => {
  assert.deepEqual(normalizarGaleria([B, A, C], A), [A, B, C]);
  // Compatibilidad: sin `imagenes`, usa `imagen_url`.
  assert.deepEqual(normalizarGaleria(null, B), [B]);
  assert.deepEqual(normalizarGaleria([], null), []);
  // Descarta inválidas y repetidas.
  assert.deepEqual(
    normalizarGaleria([B, "javascript:alert(1)", B, "  ", C], null),
    [B, C],
  );
});

test("la galería tiene un tope de 10 fotos", () => {
  const doce = Array.from({ length: 12 }, (_, i) => `https://x/${i}.jpg`);
  const galeria = normalizarGaleria(doce, null);
  assert.equal(galeria.length, MAX_FOTOS_PRODUCTO);
  assert.equal(galeria[0], "https://x/0.jpg");
  // Agregar con la galería llena no suma.
  assert.deepEqual(agregarFoto(galeria, "https://x/11.jpg"), galeria);
});

test("agregar evita repetidas y valida la URL", () => {
  assert.deepEqual(agregarFoto([A], B), [A, B]);
  assert.deepEqual(agregarFoto([A], A), [A]);
  assert.deepEqual(agregarFoto([A], "  "), [A]);
  assert.deepEqual(agregarFoto([A], "javascript:alert(1)"), [A]);
});

test("quitar, mover y marcar principal", () => {
  const galeria = [A, B, C];
  assert.deepEqual(quitarFoto(galeria, 1), [A, C]);
  assert.deepEqual(quitarFoto(galeria, 9), galeria);
  assert.deepEqual(moverFoto(galeria, 0, 1), [B, A, C]);
  assert.deepEqual(moverFoto(galeria, 2, 1), galeria);
  assert.deepEqual(hacerPrincipal(galeria, 2), [C, A, B]);
  assert.deepEqual(hacerPrincipal(galeria, 0), galeria);
});

test("galeriaTieneFotos tolera vacíos", () => {
  assert.equal(galeriaTieneFotos([A]), true);
  assert.equal(galeriaTieneFotos([]), false);
  assert.equal(galeriaTieneFotos(null), false);
  assert.equal(galeriaTieneFotos(["  "]), false);
});
