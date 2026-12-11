import { test } from "node:test";
import assert from "node:assert/strict";

import {
  normalizarContador,
  presentacionContador,
} from "../src/lib/contadorPro.ts";
import {
  PLANES_COMERCIALES,
  type PlanComercial,
} from "../src/lib/planesComerciales.ts";
import { planConTramo, precioMensualPro } from "../src/lib/planProLanding.ts";

function planPro(): PlanComercial {
  const plan = PLANES_COMERCIALES.find((item) => item.id === "pro");
  assert.ok(plan);
  if (!plan) throw new Error("sin plan Pro");
  return plan;
}

test("sin contador la landing no muestra cupos ni precio inventado", () => {
  const presentacion = presentacionContador(null);
  assert.equal(presentacion.mostrar, false);
  assert.equal(presentacion.titulo, "");
  assert.equal(presentacion.precioArs, null);
  assert.equal(presentacion.cupoSiguiente, null);
});

test("contador en cero: mensaje de lanzamiento, sin '0 altas'", () => {
  const contador = normalizarContador({
    cupos_asignados: 0,
    siguiente_cupo: 1,
    tramo: 1,
    tramo_etiqueta: "Lanzamiento 1–20",
    tope_tramo: 20,
    precio_ars: 15000,
    altas_7d: 0,
    altas_total: 0,
  });
  const presentacion = presentacionContador(contador);
  assert.equal(presentacion.mostrar, true);
  assert.equal(presentacion.ritmo, null);
  assert.equal(presentacion.escasez, null);
  assert.doesNotMatch(
    `${presentacion.titulo} ${presentacion.detalle}`,
    /0 altas|0 esta semana/i,
  );
});

test("el plan Pro de la landing usa el tramo y conserva el fallback", () => {
  const plan = planPro();
  const conTramo = planConTramo(plan, 15000);
  assert.equal(conTramo.precioArs, 15000);
  assert.equal(conTramo.precioBaseUsd, null);
  assert.equal(
    precioMensualPro(
      {
        cuposAsignados: 27,
        siguienteCupo: 28,
        tramo: 2,
        tramoEtiqueta: "Crecimiento 21–40",
        topeTramo: 40,
        precioArs: 15000,
        altas7d: 0,
        altasTotal: 27,
      },
      plan,
    ),
    15000,
  );
  assert.equal(precioMensualPro(null, plan), plan.precioArs);
});
