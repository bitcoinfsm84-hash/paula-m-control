import { test } from "node:test";
import assert from "node:assert/strict";

import {
  calendarioEstacional,
  etiquetaOcasionInterna,
  ocasionesInternasDe,
  productosDeOcasion,
} from "../src/lib/calendarioEstacional.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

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
