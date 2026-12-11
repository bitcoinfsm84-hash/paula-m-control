import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PUENTE_STORAGE_KEY,
  PUENTE_TTL_MS,
  avisoTurnosYaVisto,
  guardarPuente,
  leerPuente,
  leerPuenteDesdeBusqueda,
  limpiarAvisoTurnos,
  limpiarPuente,
  limpiarPuenteTodo,
  marcarAvisoTurnosVisto,
  normalizarNegocioPuente,
  normalizarTelPuente,
} from "../src/lib/puenteTurnos.ts";
import type { AlmacenPuente } from "../src/lib/puenteTurnos.ts";

/**
 * Puente con GADU Turnos (Fase 109).
 *
 * Lo que se protege acá: que la URL externa no pueda inyectar datos raros en el
 * alta de comercio, que la PII no se guarde vencida y que el puente nunca
 * aparezca cuando no corresponde.
 */

function almacenFalso(): AlmacenPuente & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
    removeItem: (clave) => {
      datos.delete(clave);
    },
  };
}

const URL_EJEMPLO =
  "?origen=turnos&negocio=Boutique%20Sur&tel=%2B54%209%20351%20555-1234&modulo=landing";

test("lee origen, negocio, teléfono y módulo desde la URL del login", () => {
  assert.deepEqual(leerPuenteDesdeBusqueda(URL_EJEMPLO), {
    origen: "turnos",
    negocio: "Boutique Sur",
    tel: "5493515551234",
    modulo: "landing",
  });

  // Sin `origen=turnos` no hay puente: la app no se prellena por un link suelto.
  assert.equal(
    leerPuenteDesdeBusqueda("?negocio=Boutique%20Sur&tel=1155554444"),
    null,
  );
  assert.equal(
    leerPuenteDesdeBusqueda("?origen=instagram&negocio=Boutique%20Sur"),
    null,
  );

  // Un origen válido sin datos útiles tampoco se guarda.
  assert.equal(leerPuenteDesdeBusqueda("?origen=turnos"), null);
  assert.equal(leerPuenteDesdeBusqueda(""), null);
  assert.equal(leerPuenteDesdeBusqueda(null), null);
});

test("sanea el nombre del negocio y descarta teléfonos inválidos", () => {
  assert.equal(normalizarNegocioPuente("  Boutique   Sur  "), "Boutique Sur");
  assert.equal(normalizarNegocioPuente("<script>alert(1)</script>"), "script alert(1) /script");
  assert.equal(normalizarNegocioPuente("A"), "");
  assert.equal(normalizarNegocioPuente("x".repeat(200)).length, 80);

  assert.equal(normalizarTelPuente("+54 9 351 555-1234"), "5493515551234");
  assert.equal(normalizarTelPuente("123"), "");
  assert.equal(normalizarTelPuente("no-es-un-tel"), "");
});

test("el módulo sólo acepta la allowlist (nunca una ruta libre)", () => {
  const conRuta = leerPuenteDesdeBusqueda(
    "?origen=turnos&negocio=Feria%20Uno&modulo=%2Fsuperadmin",
  );
  assert.equal(conRuta?.modulo, null);

  const conMayusculas = leerPuenteDesdeBusqueda(
    "?origen=turnos&negocio=Feria%20Uno&modulo=CATALOGO",
  );
  assert.equal(conMayusculas?.modulo, "catalogo");
});

test("también lee el puente cuando el middleware lo movió dentro de next", () => {
  assert.deepEqual(
    leerPuenteDesdeBusqueda(
      "?next=%2Fmi-pagina%3Forigen%3Dturnos%26negocio%3DFeria%26tel%3D1155554444",
      "/mi-pagina?origen=turnos&negocio=Feria&tel=1155554444",
    ),
    { origen: "turnos", negocio: "Feria", tel: "1155554444", modulo: null },
  );

  // Sin nada dentro de `next` no inventa un puente.
  assert.equal(leerPuenteDesdeBusqueda("", "/mi-pagina"), null);
});

test("guarda, relee y borra el puente con vencimiento", () => {
  const almacen = almacenFalso();
  const ahora = 1_800_000_000_000;

  guardarPuente(
    {
      origen: "turnos",
      negocio: "Boutique Sur",
      tel: "5493515551234",
      modulo: "landing",
    },
    almacen,
    ahora,
  );

  const guardado = leerPuente(almacen, ahora + 60_000);
  assert.equal(guardado?.negocio, "Boutique Sur");
  assert.equal(guardado?.tel, "5493515551234");
  assert.equal(guardado?.modulo, "landing");
  assert.equal(guardado?.guardadoEn, ahora);

  // Vencido: se borra y no se devuelve.
  assert.equal(leerPuente(almacen, ahora + PUENTE_TTL_MS + 1), null);
  assert.equal(almacen.getItem(PUENTE_STORAGE_KEY), null);

  // Borrado explícito.
  guardarPuente(
    { origen: "turnos", negocio: "Otra", tel: "", modulo: null },
    almacen,
    ahora,
  );
  assert.ok(leerPuente(almacen, ahora));
  limpiarPuente(almacen);
  assert.equal(leerPuente(almacen, ahora), null);
});

test("un reloj adelantado no revive un puente viejo ni acepta uno del futuro", () => {
  const almacen = almacenFalso();
  const ahora = 1_800_000_000_000;

  guardarPuente(
    { origen: "turnos", negocio: "Boutique Sur", tel: "", modulo: null },
    almacen,
    ahora,
  );

  // El reloj del equipo está 10 minutos atrás del momento en que se guardó.
  assert.equal(leerPuente(almacen, ahora - 10 * 60_000), null);
});

test("descarta JSON corrupto o de otro origen", () => {
  const almacen = almacenFalso();
  almacen.setItem(PUENTE_STORAGE_KEY, "{no es json");
  assert.equal(leerPuente(almacen), null);
  assert.equal(almacen.getItem(PUENTE_STORAGE_KEY), null);

  almacen.setItem(
    PUENTE_STORAGE_KEY,
    JSON.stringify({ origen: "otro", negocio: "X", tel: "", modulo: null, guardadoEn: Date.now() }),
  );
  assert.equal(leerPuente(almacen), null);

  // Una fila sin nada útil se limpia sola.
  almacen.setItem(
    PUENTE_STORAGE_KEY,
    JSON.stringify({ origen: "turnos", negocio: "", tel: "", modulo: null, guardadoEn: Date.now() }),
  );
  assert.equal(leerPuente(almacen), null);
  assert.equal(almacen.getItem(PUENTE_STORAGE_KEY), null);
});

test("sin almacenamiento (Safari privado) no rompe ni guarda nada", () => {
  assert.equal(leerPuente(null), null);
  assert.doesNotThrow(() => guardarPuente(null, null));
  assert.doesNotThrow(() =>
    guardarPuente(
      { origen: "turnos", negocio: "Boutique", tel: "", modulo: null },
      null,
    ),
  );
  assert.doesNotThrow(() => limpiarPuente(null));
});

test("el aviso de /mi-pagina se muestra una vez por sesión", () => {
  const sesion = almacenFalso();
  assert.equal(avisoTurnosYaVisto(sesion), false);
  marcarAvisoTurnosVisto(sesion);
  assert.equal(avisoTurnosYaVisto(sesion), true);
  limpiarAvisoTurnos(sesion);
  assert.equal(avisoTurnosYaVisto(sesion), false);
});

test("limpiarPuenteTodo borra sessionStorage y el resto legacy de localStorage", () => {
  const sesion = almacenFalso();
  const local = almacenFalso();
  guardarPuente(
    { origen: "turnos", negocio: "Boutique", tel: "", modulo: "landing" },
    sesion,
  );
  local.setItem(
    PUENTE_STORAGE_KEY,
    JSON.stringify({
      origen: "turnos",
      negocio: "Vieja",
      tel: "5493515551234",
      modulo: null,
      guardadoEn: Date.now(),
    }),
  );

  limpiarPuenteTodo(sesion, local);

  assert.equal(sesion.getItem(PUENTE_STORAGE_KEY), null);
  assert.equal(local.getItem(PUENTE_STORAGE_KEY), null);
  assert.doesNotThrow(() => limpiarPuenteTodo(null, null));
});
