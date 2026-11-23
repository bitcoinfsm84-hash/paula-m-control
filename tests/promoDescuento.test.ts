import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  aplicarPromoAProducto,
  calcularDescuentoPromo,
  type PromoPublica,
} from "../src/lib/promoRelampago.ts";

const promo = readFileSync(
  new URL("../src/components/catalogo/promo-relampago.tsx", import.meta.url),
  "utf8",
);
const editor = readFileSync(
  new URL(
    "../src/components/productos/promo-relampago-editor.tsx",
    import.meta.url,
  ),
  "utf8",
);
const sql = readFileSync(
  new URL(
    "../supabase/migrations/20270116000000_promo_descuento_simultaneas.sql",
    import.meta.url,
  ),
  "utf8",
);
const carruselPromos = readFileSync(
  new URL(
    "../src/components/catalogo/promo-relampago-carrusel.tsx",
    import.meta.url,
  ),
  "utf8",
);

const producto = {
  id: "p1",
  nombre: "Acolchado",
  categoria: "Hogar",
  descripcion: null,
  precio_venta: 10000,
  precio_oferta: null,
  stock_actual: 4,
  imagen_url: null,
};

test("calcula descuento por porcentaje o precio promocional", () => {
  assert.deepEqual(calcularDescuentoPromo(10000, 20, null), {
    normal: 10000,
    promocional: 8000,
    porcentaje: 20,
  });
  assert.deepEqual(calcularDescuentoPromo(10000, null, 7500), {
    normal: 10000,
    promocional: 7500,
    porcentaje: 25,
  });
  assert.equal(calcularDescuentoPromo(10000, null, 10000), null);
});

test("el precio promocional no modifica el precio base", () => {
  const fila: PromoPublica = {
    producto,
    terminaEn: new Date(Date.now() + 86400000).toISOString(),
    mensaje: "",
    precioPromocional: 8000,
    descuentoPorcentaje: 20,
    cuotasCantidad: 3,
    montoCuota: 2666.67,
  };
  const aplicado = aplicarPromoAProducto(producto, fila);
  assert.equal(aplicado.precio_venta, 10000);
  assert.equal(aplicado.precio_oferta, 8000);
  assert.equal(aplicado.promo_cuotas, 3);
  assert.equal(aplicado.promo_monto, 2666.67);
  assert.equal(producto.precio_oferta, null);
});

test("el editor y la promo muestran porcentaje, tachado y simultaneidad", () => {
  assert.match(editor, /Descuento %/);
  assert.match(editor, /Precio promocional/);
  assert.match(editor, /simultanea/);
  assert.match(promo, /line-through/);
  assert.match(promo, /OFF/);
});

test("el SQL agrega descuento, simultaneidad y RPC de lista", () => {
  assert.match(sql, /precio_promocional/);
  assert.match(sql, /descuento_porcentaje/);
  assert.match(sql, /simultanea/);
  assert.match(sql, /catalogo_promos_activas/);
  assert.match(sql, /security definer/);
  assert.match(sql, /grant execute on function public\.catalogo_promos_activas/);
});

test("las promos simultáneas rotan con flechas, pausa y reduced-motion", () => {
  assert.match(carruselPromos, /Oferta relámpago anterior/);
  assert.match(carruselPromos, /Oferta relámpago siguiente/);
  assert.match(carruselPromos, /6500/);
  assert.match(carruselPromos, /prefers-reduced-motion/);
  assert.match(carruselPromos, /\$\{indice \+ 1\}\/\$\{total\}/);
});
