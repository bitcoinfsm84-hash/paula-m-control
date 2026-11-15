import { test } from "node:test";
import assert from "node:assert/strict";

import {
  accionMiembro,
  etiquetaMiembro,
  ordenarMiembros,
  resumenEquipo,
  tonoMensajeAccion,
  tonoMensajeInvitacion,
  type MiembroPanel,
} from "../src/app/admin/equipo/equipoPanel.ts";

/**
 * Decisiones puras del panel "Mi equipo".
 *
 * No repiten los tests de `src/lib/negocio.ts` (mensajes/etiquetas): acá se
 * cubre qué acción mostrar por fila, el resumen de activos y el tono del aviso.
 */

function miembro(
  id: string,
  extra: Partial<MiembroPanel> = {},
): MiembroPanel {
  return {
    usuarioId: id,
    email: `${id}@test.local`,
    nombre: id,
    rol: "empleado",
    activo: true,
    creadoEn: "2026-11-01T00:00:00.000Z",
    esDueno: false,
    ...extra,
  };
}

test("la dueña no tiene acción; el resto se desactiva o reactiva", () => {
  assert.equal(
    accionMiembro({ esDueno: true, activo: true }),
    "ninguna",
  );
  // Aunque una fila de la dueña llegue inactiva por un dato viejo, no se toca.
  assert.equal(
    accionMiembro({ esDueno: true, activo: false }),
    "ninguna",
  );
  assert.equal(accionMiembro({ esDueno: false, activo: true }), "desactivar");
  assert.equal(accionMiembro({ esDueno: false, activo: false }), "reactivar");
});

test("resumenEquipo cuenta activos, inactivos e invitados sin la dueña", () => {
  const miembros = [
    miembro("paula", { esDueno: true, rol: "admin" }),
    miembro("ana", { activo: true }),
    miembro("bea", { activo: false }),
    miembro("caro", { activo: true, rol: "revendedor" }),
  ];

  assert.deepEqual(resumenEquipo(miembros), {
    total: 4,
    activos: 3,
    inactivos: 1,
    invitados: 3,
  });
});

test("resumenEquipo con solo la dueña no cuenta invitados", () => {
  const soloDuenia = [miembro("paula", { esDueno: true, rol: "admin" })];
  assert.deepEqual(resumenEquipo(soloDuenia), {
    total: 1,
    activos: 1,
    inactivos: 0,
    invitados: 0,
  });
  assert.deepEqual(resumenEquipo([]), {
    total: 0,
    activos: 0,
    inactivos: 0,
    invitados: 0,
  });
});

test("ordenarMiembros pone la dueña primero y respeta el orden del resto", () => {
  const lista = [
    miembro("ana"),
    miembro("bea", { activo: false }),
    miembro("paula", { esDueno: true, rol: "admin" }),
    miembro("caro"),
  ];
  const original = [...lista];

  const ordenada = ordenarMiembros(lista);

  assert.deepEqual(
    ordenada.map((fila) => fila.usuarioId),
    ["paula", "ana", "bea", "caro"],
  );
  // No mutamos la lista original (la RPC puede devolver otro orden mañana).
  assert.deepEqual(
    lista.map((fila) => fila.usuarioId),
    original.map((fila) => fila.usuarioId),
  );
});

test("tonoMensajeInvitacion: éxito verde, faltantes ámbar, resto rojo", () => {
  assert.equal(tonoMensajeInvitacion(true, "invitado"), "success");
  assert.equal(tonoMensajeInvitacion(true, "actualizado"), "success");
  // "no_existe" es la instrucción de que primero entre con Google: no es rojo.
  assert.equal(tonoMensajeInvitacion(false, "no_existe"), "aviso");
  assert.equal(tonoMensajeInvitacion(false, "sin_sql"), "aviso");
  assert.equal(tonoMensajeInvitacion(false, "es_dueno"), "error");
  assert.equal(tonoMensajeInvitacion(false, "email_invalido"), "error");
  assert.equal(tonoMensajeInvitacion(false, "error"), "error");
  assert.equal(tonoMensajeInvitacion(false, undefined), "error");
});

test("tonoMensajeAccion: los bloqueos esperados son avisos ámbar", () => {
  assert.equal(tonoMensajeAccion(true, "actualizado"), "success");
  for (const motivo of ["sin_sql", "es_yo", "es_dueno", "no_miembro"]) {
    assert.equal(tonoMensajeAccion(false, motivo), "aviso", motivo);
  }
  assert.equal(tonoMensajeAccion(false, "error"), "error");
  assert.equal(tonoMensajeAccion(false, null), "error");
});

test("la etiqueta distingue dueña real de co-admin", () => {
  assert.equal(
    etiquetaMiembro(miembro("paula", { rol: "admin", esDueno: true })),
    "Dueña",
  );
  assert.equal(
    etiquetaMiembro(miembro("franco", { rol: "admin", esDueno: false })),
    "Co-admin",
  );
  assert.equal(
    etiquetaMiembro(miembro("empleada", { rol: "empleado" })),
    "Empleada",
  );
});
