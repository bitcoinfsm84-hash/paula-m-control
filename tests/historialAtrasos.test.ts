import { test } from "node:test";
import assert from "node:assert/strict";

import { aplicarReprogramacion, sanitizarNotaPromesa } from "../src/lib/reprogramacion.ts";
import {
  calcularHistorialAtrasos,
  puedeVerHistorial,
} from "../src/lib/historialAtrasos.ts";
import type { Cuota } from "../src/types/models.ts";

function cuota(extra: Partial<Cuota> = {}): Cuota {
  return {
    id: "c1",
    user_id: "u1",
    venta_id: "v1",
    numero_cuota: 1,
    monto: 1000,
    monto_pagado: 0,
    fecha_vencimiento: "2026-11-10",
    estado: "pendiente",
    fecha_pago: null,
    created_at: "2026-11-01T00:00:00.000Z",
    ...extra,
  };
}

test("reprogramar mueve la fecha, deja nota y agrega el evento al historial", () => {
  const actualizada = aplicarReprogramacion(cuota(), {
    fechaNueva: "2026-11-20",
    nota: "  Paga el jueves  ",
    ahora: "2026-11-15T12:00:00.000Z",
    usuarioId: "u1",
  });

  assert.equal(actualizada.fecha_vencimiento, "2026-11-20");
  assert.equal(actualizada.estado, "pendiente");
  assert.equal(actualizada.nota_promesa, "Paga el jueves");
  assert.equal(actualizada.reprogramada_en, "2026-11-15T12:00:00.000Z");
  assert.equal(actualizada.historial_reprogramaciones?.length, 1);
  assert.equal(
    actualizada.historial_reprogramaciones?.[0].fecha_original,
    "2026-11-10",
  );
  assert.equal(
    actualizada.historial_reprogramaciones?.[0].fecha_nueva,
    "2026-11-20",
  );
});

test("una segunda reprogramación conserva el historial", () => {
  const primera = aplicarReprogramacion(cuota(), {
    fechaNueva: "2026-11-20",
    nota: "Paga el jueves",
    ahora: "2026-11-15T12:00:00.000Z",
  });
  const segunda = aplicarReprogramacion(primera, {
    fechaNueva: "2026-11-27",
    nota: "Se le complicó",
    ahora: "2026-11-21T12:00:00.000Z",
  });

  assert.equal(segunda.historial_reprogramaciones?.length, 2);
  assert.equal(segunda.nota_promesa, "Se le complicó");
});

test("la nota se limpia y se limita a 120 caracteres", () => {
  assert.equal(sanitizarNotaPromesa("  <b>Hola</b>   jueves  "), "Hola jueves");
  assert.equal(sanitizarNotaPromesa("x".repeat(200)).length, 120);
});

test("la calificación distingue al día, ocasional y recurrente", () => {
  const alDia = calcularHistorialAtrasos(
    [
      cuota({
        fecha_vencimiento: "2026-11-20",
        monto_pagado: 1000,
        estado: "pagada",
        fecha_pago: "2026-11-18T10:00:00.000Z",
      }),
    ],
    "2026-11-22",
  );
  assert.equal(alDia.calificacion, "al-dia");

  const ocasional = calcularHistorialAtrasos(
    [
      cuota({ fecha_vencimiento: "2026-11-10" }),
      cuota({
        id: "c2",
        numero_cuota: 2,
        fecha_vencimiento: "2026-11-25",
      }),
    ],
    "2026-11-22",
  );
  assert.equal(ocasional.calificacion, "ocasional");
  assert.equal(ocasional.vencidas, 1);

  const recurrente = calcularHistorialAtrasos(
    [
      cuota({
        fecha_vencimiento: "2026-11-10",
        historial_reprogramaciones: [
          {
            id: "r1",
            fecha_original: "2026-11-01",
            fecha_nueva: "2026-11-10",
            nota: "Paga el jueves",
            reprogramada_en: "2026-11-02T12:00:00.000Z",
          },
        ],
      }),
      cuota({
        id: "c2",
        numero_cuota: 2,
        fecha_vencimiento: "2026-11-01",
        historial_reprogramaciones: [
          {
            id: "r2",
            fecha_original: "2026-10-20",
            fecha_nueva: "2026-11-01",
            nota: null,
            reprogramada_en: "2026-10-30T12:00:00.000Z",
          },
        ],
      }),
    ],
    "2026-11-22",
  );
  assert.equal(recurrente.calificacion, "recurrente");
  assert.equal(recurrente.reprogramaciones, 2);
  assert.ok(recurrente.eventos.some((evento) => evento.detalle.includes("Paga el jueves")));
});

test("un pago posterior al vencimiento cuenta como atraso histórico", () => {
  const resumen = calcularHistorialAtrasos(
    [
      cuota({
        fecha_vencimiento: "2026-11-01",
        monto_pagado: 1000,
        estado: "pagada",
        fecha_pago: "2026-11-10T12:00:00.000Z",
      }),
    ],
    "2026-11-22",
  );
  assert.equal(resumen.pagadasConAtraso, 1);
  assert.equal(resumen.diasAtrasoMax, 9);
  assert.equal(resumen.calificacion, "ocasional");
});

test("la visibilidad del historial respeta el rol y la cartera", () => {
  assert.equal(puedeVerHistorial("admin", null, "u1"), true);
  assert.equal(puedeVerHistorial("empleado", null, "u1"), true);
  assert.equal(puedeVerHistorial("revendedor", "u1", "u1"), true);
  assert.equal(puedeVerHistorial("revendedor", "u2", "u1"), false);
  assert.equal(puedeVerHistorial("superadmin", "u1", "u1"), false);
  assert.equal(puedeVerHistorial(null, "u1", "u1"), false);
});
