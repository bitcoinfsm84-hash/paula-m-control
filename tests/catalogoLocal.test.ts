import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const vidriera = readFileSync(
  new URL("../src/components/catalogo/vidriera-catalogo.tsx", import.meta.url),
  "utf8",
);
const intereses = readFileSync(
  new URL("../src/components/catalogo/intereses-comprador.tsx", import.meta.url),
  "utf8",
);
const interesesDatos = readFileSync(
  new URL("../src/components/catalogo/intereses.ts", import.meta.url),
  "utf8",
);
const detalle = readFileSync(
  new URL("../src/components/catalogo/detalle-producto-publico.tsx", import.meta.url),
  "utf8",
);

test("la barra tiene acceso directo a Guardados y usa el filtro existente", () => {
  assert.match(vidriera, /aria-pressed=\{soloGuardados\}/);
  assert.match(vidriera, /Guardados/);
  assert.match(vidriera, /favoritos\.length/);
  assert.match(vidriera, /setSoloGuardados/);
});

test("¿Qué buscás? incluye intenciones y perfiles rápidos locales", () => {
  assert.match(intereses, /INTENCIONES_RAPIDAS/);
  assert.match(intereses, /PERFILES_RAPIDOS/);
  assert.match(interesesDatos, /Para regalar|Para mí|Hogar y familia/);
  assert.match(interesesDatos, /Estilo masculino|Estilo femenino|Unisex/);
  assert.match(interesesDatos, /En pareja|Padre \/ Madre \/ Familia/);
  assert.match(intereses, /Se guarda sólo en este dispositivo/);
});

test("el aprendizaje se registra al abrir productos y al sumar a la consulta", () => {
  assert.match(detalle, /registrarAprendizaje\("producto"/);
  assert.match(vidriera, /registrarAprendizaje\("consulta"/);
  assert.match(vidriera, /registrarAprendizaje\("busqueda"/);
  assert.match(vidriera, /ordenarPorAfinidad/);
});
