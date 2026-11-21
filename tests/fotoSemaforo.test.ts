import { test } from "node:test";
import assert from "node:assert/strict";

import {
  estadoFotoProducto,
  filtrarProductosPorFoto,
} from "../src/lib/producto.ts";

/**
 * Fase 63 — semáforo interno de fotos.
 */

const SIN_FOTO = { id: "rojo", imagen_url: null, imagenes: [] };
const AMARILLO = { id: "amarillo", imagen_url: "https://x/a.jpg" };
const VERDE = {
  id: "verde",
  imagen_url: "https://x/a.jpg",
  foto_actualizada_en: "2026-11-21T10:00:00.000Z",
};
const GALEIRA = {
  id: "galeria",
  imagen_url: null,
  imagenes: ["https://x/b.jpg"],
};

test("sin foto es rojo", () => {
  assert.deepEqual(estadoFotoProducto(SIN_FOTO), {
    estado: "rojo",
    motivo: "sin_foto",
    manual: false,
  });
});

test("foto previa sin fecha es amarillo", () => {
  assert.deepEqual(estadoFotoProducto(AMARILLO), {
    estado: "amarillo",
    motivo: "foto_previa",
    manual: false,
  });
});

test("foto subida/cambiada es verde", () => {
  assert.deepEqual(estadoFotoProducto(VERDE), {
    estado: "verde",
    motivo: "foto_actualizada",
    manual: false,
  });
  // También vale si la foto está sólo en la galería.
  assert.equal(
    estadoFotoProducto({ ...GALEIRA, foto_actualizada_en: "2026-11-21" }).estado,
    "verde",
  );
});

test("el estado manual gana sobre el automático", () => {
  assert.deepEqual(
    estadoFotoProducto({ ...VERDE, foto_estado: "rojo" }),
    { estado: "rojo", motivo: "manual", manual: true },
  );
  assert.deepEqual(
    estadoFotoProducto({ ...VERDE, foto_estado: "amarillo" }),
    { estado: "amarillo", motivo: "manual", manual: true },
  );
  assert.deepEqual(
    estadoFotoProducto({ ...SIN_FOTO, foto_estado: "verde" }),
    { estado: "verde", motivo: "manual", manual: true },
  );
});

test("filtros del editor: rojo urgente y todo lo no verde", () => {
  const productos = [
    SIN_FOTO,
    AMARILLO,
    VERDE,
    { ...VERDE, foto_estado: "rojo" as const },
    { ...VERDE, foto_estado: "amarillo" as const },
  ];

  assert.deepEqual(
    filtrarProductosPorFoto(productos, "sin_foto").map((p) => p.id),
    ["rojo", "verde"],
  );
  assert.deepEqual(
    filtrarProductosPorFoto(productos, "revisar").map((p) => p.id),
    ["rojo", "amarillo", "verde", "verde"],
  );
  assert.equal(filtrarProductosPorFoto(productos, "todas").length, 5);
});

test("un producto sin foto entra en faltan fotos aunque no tenga estado", () => {
  assert.equal(
    filtrarProductosPorFoto([SIN_FOTO], "sin_foto").length,
    1,
  );
  assert.equal(
    filtrarProductosPorFoto([SIN_FOTO], "revisar").length,
    1,
  );
});
