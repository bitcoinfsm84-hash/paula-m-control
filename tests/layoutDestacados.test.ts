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
const tarjeta = readFileSync(
  new URL("../src/components/catalogo/tarjeta-producto.tsx", import.meta.url),
  "utf8",
);
const promoControl = readFileSync(
  new URL(
    "../src/components/catalogo/promo-relampago-carrusel.tsx",
    import.meta.url,
  ),
  "utf8",
);

test("con promo activa el destacado muestra 1 y comparte fila compacta", () => {
  assert.equal(cantidadDestacadosVisibles(true), 1);
  assert.match(vidriera, /grid h-\[22rem\] w-full grid-cols-2 items-stretch gap-3/);
  assert.match(vidriera, /sm:h-\[24rem\]/);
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

test("la promo presenta foto arriba e información legible abajo", () => {
  assert.match(promo, /flex h-full min-h-0 flex-col/);
  assert.match(promo, /flex-\[1\.55\]/);
  assert.match(promo, /text-ink/);
  assert.match(promo, /bg-ink/);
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

test("la insignia y el carrusel no se superponen ni se cortan", () => {
  assert.match(promo, /max-w-\[52%\]/);
  assert.match(promo, /whitespace-nowrap/);
  assert.match(promo, /left-1\.5 top-1\.5 z-30/);
  assert.match(promoControl, /right-1\.5 top-7 z-30/);
  assert.match(promoControl, /h-7 w-7/);
});

test("las tarjetas del catálogo son más compactas sin perder el marco vertical", () => {
  assert.match(tarjeta, /p-2\.5 sm:p-3/);
  assert.match(tarjeta, /min-h-\[2rem\]/);
  assert.match(tarjeta, /text-\[0\.92rem\]/);
  assert.match(tarjeta, /aspecto="4\/5"/);
  assert.match(tarjeta, /compacto/);
  assert.match(tarjeta, /const href = urlProducto/);
  assert.match(tarjeta, /window\.location\.assign\(href\)/);
  assert.match(vidriera, /gap-y-4/);
});

test("la oferta relámpago usa texto oscuro sobre superficie y no sobre la foto", () => {
  assert.match(promo, /bg-surface-2/);
  assert.match(promo, /text-ink-3 line-through/);
  assert.match(promo, /bg-ink/);
  assert.doesNotMatch(promo, /from-black\/90 via-black\/35/);
  assert.match(promoControl, /bg-black\/50/);
});
