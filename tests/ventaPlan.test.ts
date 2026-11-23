import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const venta = readFileSync(
  new URL("../src/app/ventas/nueva/page.tsx", import.meta.url),
  "utf8",
);
const datos = readFileSync(
  new URL("../src/hooks/useData.ts", import.meta.url),
  "utf8",
);

test("el resumen y la boleta usan las cuotas efectivas del plan", () => {
  assert.match(venta, /en \$\{cuotasDelPlan\}/);
  assert.match(venta, /totalCuotas: cuotasDelPlan/);
  assert.match(venta, /— \{cuotasDelPlan\} \{etiquetaCuotas\}/);
  assert.match(venta, /\$\{cuotasDelPlan\} \$\{NOMBRE_FRECUENCIA/);
  assert.match(venta, /cuotasDelPlan === 1 \? "cuota"/);
});

test("el producto precargado no salta el paso del cliente", () => {
  assert.match(venta, /if \(clienteValido\) setPaso\(2\);/);
  assert.match(venta, /else setPaso\(1\);/);
});

test("la venta local queda atribuida antes del pull", () => {
  assert.match(datos, /creado_por: userId/);
});

test("la promo de contado sin cuotas aclara que el plan es de lista", () => {
  assert.match(venta, /planListaConPromoContado/);
  assert.match(venta, /La oferta relámpago es de contado/);
  assert.match(venta, /cargá cuotas en la oferta/);
});
