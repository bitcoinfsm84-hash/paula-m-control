import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { cantidadDestacadosVisibles } from "../src/lib/promoRelampago.ts";

const vidriera = readFileSync(
  new URL("../src/components/catalogo/vidriera-catalogo.tsx", import.meta.url),
  "utf8",
);
const carrusel = readFileSync(
  new URL(
    "../src/components/catalogo/carrusel-destacados.tsx",
    import.meta.url,
  ),
  "utf8",
);
const promo = readFileSync(
  new URL("../src/components/catalogo/promo-relampago.tsx", import.meta.url),
  "utf8",
);
const detalle = readFileSync(
  new URL("../src/components/catalogo/detalle-producto-publico.tsx", import.meta.url),
  "utf8",
);

test("con promo activa el destacado muestra 1 y comparte fila", () => {
  assert.equal(cantidadDestacadosVisibles(true), 1);
  assert.match(vidriera, /grid h-\[27rem\] w-full grid-cols-2 items-stretch gap-3/);
  assert.match(vidriera, /cantidadDestacadosVisibles/);
  assert.match(vidriera, /PromoRelampagoCarrusel/);
  assert.match(carrusel, /h-full/);
  assert.match(promo, /h-full/);
});

test("sin promo el destacado ocupa el ancho y muestra 2 productos", () => {
  assert.equal(cantidadDestacadosVisibles(false), 2);
  assert.match(vidriera, /flex w-full flex-col gap-3 sm:max-w-sm/);
  assert.match(carrusel, /grid-cols-2/);
  assert.match(carrusel, /cantidadVisible/);
});

test("la promo comparte fila y avisa al vencer para liberar el ancho", () => {
  assert.match(promo, /compacto/);
  assert.match(promo, /onCerrar/);
  assert.match(promo, /cuenta\?\.vencida/);
  assert.match(promo, /flex[^"]*flex-col/);
  assert.match(promo, /min-h-0/);
});

test("la promo prioriza foto, reloj y título, sin Agregar", () => {
  assert.match(promo, /absolute inset-0/);
  assert.match(promo, /bg-gradient-to-t/);
  assert.match(promo, /role="timer"/);
  assert.match(promo, /Ver producto/);
  assert.doesNotMatch(promo, /ControlCantidadConsulta|onAgregar/);
  assert.match(detalle, /AvisoPromoProducto/);
});

test("la rotación se pausa al interactuar y se reanuda al continuar", () => {
  assert.match(carrusel, /onPointerUp/);
  assert.match(carrusel, /onTouchEnd/);
  assert.doesNotMatch(carrusel, /pausadoManual/);
  assert.match(carrusel, /6,500|6500/);
});

test("el destacado conserva etiqueta superior, enlace y sólo título", () => {
  assert.match(carrusel, /z-20/);
  assert.match(carrusel, /aria-label=\{`Ver \$\{producto\.nombre\}`\}/);
  assert.match(carrusel, /producto\.nombre/);
  assert.doesNotMatch(carrusel, /precioCatalogo|preciosProducto|Ver producto/);
});
