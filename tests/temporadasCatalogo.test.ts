import { test } from "node:test";
import assert from "node:assert/strict";

import {
  avisoCatalogo,
  ordenBaseVivo,
  priorizarCatalogo,
  temporadaDeFecha,
} from "../src/lib/temporadasCatalogo.ts";
import { ocasionActiva } from "../src/lib/calendarioEstacional.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

function producto(extra: Partial<ProductoCatalogo>): ProductoCatalogo {
  return {
    id: "p",
    nombre: "Producto",
    categoria: "General",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

test("detecta la temporada del hemisferio sur por fecha", () => {
  assert.equal(temporadaDeFecha("2026-01-15").id, "verano");
  assert.equal(temporadaDeFecha("2026-04-15").id, "otono");
  assert.equal(temporadaDeFecha("2026-07-15").id, "invierno");
  assert.equal(temporadaDeFecha("2026-10-15").id, "primavera");
  assert.equal(temporadaDeFecha("2026-11-22").id, "primavera");
});

test("el 22 de noviembre Navidad gana sobre la temporada", () => {
  const hoy = "2026-11-22";
  const ocasion = ocasionActiva(hoy);
  assert.equal(ocasion?.id, "navidad");
  assert.equal(temporadaDeFecha(hoy).id, "primavera");
});

test("la cascada prioriza la ocasión y conserva todos los productos", () => {
  const productos = [
    producto({ id: "perfume", nombre: "Perfume floral", categoria: "Perfumes" }),
    producto({ id: "taladro", nombre: "Taladro", categoria: "Herramientas" }),
    producto({ id: "remera", nombre: "Remera fresca", categoria: "Ropa" }),
  ];

  const orden = priorizarCatalogo(productos, {
    hoyISO: "2026-11-22",
    ocasion: ocasionActiva("2026-11-22"),
    temporada: temporadaDeFecha("2026-11-22"),
  });

  assert.equal(orden.length, productos.length);
  assert.equal(orden[0].id, "perfume");
});

test("sin fecha festiva usa temporada; sin campaña mantiene orden base", () => {
  const productos = [
    producto({ id: "remera", nombre: "Remera", categoria: "Ropa", descripcion: "liviana" }),
    producto({ id: "campera", nombre: "Campera", categoria: "Ropa", descripcion: "abrigo" }),
    producto({ id: "juguete", nombre: "Juguete", categoria: "Juguetes" }),
  ];

  const verano = priorizarCatalogo(productos, {
    hoyISO: "2026-01-15",
    temporada: temporadaDeFecha("2026-01-15"),
  });
  assert.equal(verano[0].id, "remera");

  const sinCampana = priorizarCatalogo(productos, {
    hoyISO: "2026-05-01",
    temporada: null,
  });
  assert.equal(sinCampana.length, productos.length);
});

test("el orden base intercala categorías y no repite productos", () => {
  const productos = [
    producto({ id: "a1", categoria: "A" }),
    producto({ id: "a2", categoria: "A" }),
    producto({ id: "b1", categoria: "B" }),
    producto({ id: "b2", categoria: "B" }),
    producto({ id: "c1", categoria: "C" }),
  ];

  const orden = ordenBaseVivo(productos, "2026-11-22");
  assert.equal(orden.length, productos.length);
  assert.equal(new Set(orden.map((fila) => fila.id)).size, productos.length);
  assert.notDeepEqual(
    orden.map((fila) => fila.id),
    ["a1", "a2", "b1", "b2", "c1"],
  );
});

test("el aviso muestra festividad sin filtros y temporada cuando no hay fiesta", () => {
  const ocasion = ocasionActiva("2026-11-22");
  const festivo = avisoCatalogo({
    sinFiltroExplicito: true,
    ocasion,
    temporada: temporadaDeFecha("2026-11-22"),
  });
  assert.equal(festivo?.tipo, "festiva");
  assert.equal(festivo?.etiqueta, "Navidad");
  assert.match(festivo?.detalle ?? "", /33 días/);

  const temporada = avisoCatalogo({
    sinFiltroExplicito: true,
    ocasion: null,
    temporada: temporadaDeFecha("2026-11-22"),
  });
  assert.equal(temporada?.tipo, "temporada");
  assert.equal(temporada?.etiqueta, "Temporada Primavera");
});

test("el aviso se oculta con búsqueda, categoría o filtro explícito", () => {
  const ocasion = ocasionActiva("2026-11-22");
  assert.equal(
    avisoCatalogo({
      sinFiltroExplicito: false,
      ocasion,
      temporada: temporadaDeFecha("2026-11-22"),
    }),
    null,
  );
});