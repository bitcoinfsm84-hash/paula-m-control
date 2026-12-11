import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PRECIOS_PLAN,
  mensajeUpgradeWhatsApp,
  precioProDesde,
  textoPrecioProDesde,
} from "../src/lib/planPro.ts";

test("el precio Pro público usa el tramo del contador y cae al estándar", () => {
  assert.equal(precioProDesde(null), PRECIOS_PLAN.pro);
  assert.equal(precioProDesde({ precioArs: null }), PRECIOS_PLAN.pro);
  assert.equal(precioProDesde({ precioArs: 0 }), PRECIOS_PLAN.pro);
  assert.equal(precioProDesde({ precioArs: 15_000 }), 15_000);
  assert.equal(precioProDesde({ precioArs: 25_000.4 }), 25_000);
});

test("el texto del precio Pro aclara que es 'desde' el tramo vigente", () => {
  const texto = textoPrecioProDesde({ precioArs: 15_000 });
  assert.match(texto, /^desde /);
  assert.match(texto, /15\.000/);
  assert.match(texto, /\/mes$/);
});

test("el mensaje de upgrade agrega cupo, tramo, monto y referencia", () => {
  const mensaje = mensajeUpgradeWhatsApp("pro", "Couture Boutique", {
    cuenta: "duena@test.local",
    slug: "couture-boutique",
    cupo: 27,
    tramo: 2,
    monto: 20_000,
    alias: "paula.boutique",
    referencia: "GADU-COUTURE-BOUTIQUE-20261211",
    garantia: true,
    sinPermanencia: true,
  });

  assert.match(mensaje, /Comercio|Mi comercio es Couture Boutique/);
  assert.match(mensaje, /Cuenta: duena@test\.local/);
  assert.match(mensaje, /Página: \/couture-boutique/);
  assert.match(mensaje, /Cupo: #27 · Tramo 2/);
  assert.match(mensaje, /Monto: .*20\.000/);
  assert.match(mensaje, /alias paula\.boutique/);
  assert.match(mensaje, /Referencia: GADU-COUTURE-BOUTIQUE-20261211/);
  assert.match(mensaje, /Garantía de 20 días/);
  assert.match(mensaje, /Sin permanencia/);
});
