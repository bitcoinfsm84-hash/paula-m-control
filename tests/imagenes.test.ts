import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_IMAGEN_BYTES,
  detectarTipoImagen,
  validarTamanoImagen,
} from "../src/lib/imagenes.ts";

test("detecta JPEG por magic bytes", () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(detectarTipoImagen(bytes), "image/jpeg");
});

test("detecta PNG por magic bytes", () => {
  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
  ]);
  assert.equal(detectarTipoImagen(bytes), "image/png");
});

test("detecta WebP por RIFF/WEBP", () => {
  const bytes = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  ]);
  assert.equal(detectarTipoImagen(bytes), "image/webp");
});

test("rechaza archivos que sólo cambian la extensión", () => {
  const bytes = new TextEncoder().encode("<script>alert(1)</script>");
  assert.equal(detectarTipoImagen(bytes), null);
});

test("aplica el límite de 5 MB", () => {
  assert.equal(validarTamanoImagen(1).ok, true);
  assert.equal(validarTamanoImagen(MAX_IMAGEN_BYTES).ok, true);
  assert.equal(validarTamanoImagen(MAX_IMAGEN_BYTES + 1).ok, false);
  assert.equal(validarTamanoImagen(0).ok, false);
});
