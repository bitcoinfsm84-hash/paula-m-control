import { test } from "node:test";
import assert from "node:assert/strict";

import {
  clienteAptoParaVenta,
  clientesVisibles,
  esClienteVisible,
  esDelNegocio,
  estamparTenencia,
  evaluarDependenciaHija,
  filtrarPorClientes,
  filtrarPorNegocio,
  idsVisibles,
  negocioParaEscritura,
  perteneceAlEquipo,
  type EquipoSync,
  type FilaTenencia,
} from "../src/lib/tenencia.ts";
import type { Acceso } from "../src/lib/accesoActual.ts";

/**
 * Tests de pertenencia multi-tenant (puros).
 *
 * No importan Dexie ni Supabase a propósito: corren en `node --test` sin
 * navegador y bloquean una regresión de aislamiento antes de tocar datos reales.
 */

const UUID_ADMIN = "11111111-1111-1111-1111-111111111111";
const UUID_EMPLEADA = "22222222-2222-2222-2222-222222222222";
const UUID_REVENDEDORA = "33333333-3333-3333-3333-333333333333";
const NEGOCIO_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const NEGOCIO_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

function accesoDe(rol: Acceso["rol"], extras: Partial<Acceso> = {}): Acceso {
  return {
    userId: UUID_ADMIN,
    email: "paula@test.local",
    nombre: "Paula",
    rol,
    negocioId: NEGOCIO_A,
    nombreNegocio: "Paula M control",
    activo: true,
    fuente: "nube",
    consultadoEn: "2026-11-14T00:00:00.000Z",
    ...extras,
  };
}

const admin = accesoDe("admin");
const empleada = accesoDe("empleado", { userId: UUID_EMPLEADA });
const revendedora = accesoDe("revendedor", { userId: UUID_REVENDEDORA });

function cliente(
  id: string,
  creadoPor: string | null,
  negocioId: string | null = NEGOCIO_A,
): FilaTenencia & { id: string; nombre: string; telefono: string | null } {
  return {
    id,
    nombre: `Cliente ${id}`,
    telefono: null,
    creado_por: creadoPor,
    negocio_id: negocioId,
    user_id: creadoPor,
  };
}

const clientes: Array<FilaTenencia & { id: string; nombre: string; telefono: string | null }> = [
  cliente("c-paula-1", UUID_ADMIN),
  cliente("c-paula-2", UUID_ADMIN),
  cliente("c-ana-1", UUID_REVENDEDORA),
  cliente("c-otro-negocio", UUID_ADMIN, NEGOCIO_B),
  // Fila vieja anterior a multi-tenant: sin negocio_id ni autor.
  { id: "c-viejo", nombre: "Viejo", telefono: "11", negocio_id: null, creado_por: null },
];

const ids = (filas: ReadonlyArray<{ id: string }>): string[] =>
  filas.map((fila) => fila.id).sort();

/* -------------------------------------------------------------------------- */
/* Modo legado / sin acceso                                                    */
/* -------------------------------------------------------------------------- */

test("sin acceso no se muestra ningún cliente", () => {
  assert.deepEqual(clientesVisibles(clientes, null), []);
  assert.deepEqual(clientesVisibles(clientes, undefined), []);
  assert.equal(esClienteVisible(clientes[0], null), false);
  assert.deepEqual(filtrarPorNegocio(clientes, null), []);
  assert.equal(esDelNegocio(clientes[0], null), false);
});

test("modo legado (sin negocio) acepta filas viejas y no filtra por tenant", () => {
  const legado = accesoDe("admin", { negocioId: null, fuente: "legado" });
  assert.equal(esDelNegocio({ negocio_id: NEGOCIO_B }, legado), true);
  assert.equal(esDelNegocio({ negocio_id: null }, legado), true);
  assert.equal(esDelNegocio({}, legado), true);
  // La fila de otro negocio también pasa: en modo legado no hay tenant.
  assert.deepEqual(ids(clientesVisibles(clientes, legado)), [
    "c-ana-1",
    "c-otro-negocio",
    "c-paula-1",
    "c-paula-2",
    "c-viejo",
  ]);
});

/* -------------------------------------------------------------------------- */
/* Visibilidad por rol                                                         */
/* -------------------------------------------------------------------------- */

test("la dueña ve todos los clientes de su negocio, no los de otro", () => {
  const visibles = clientesVisibles(clientes, admin);
  assert.deepEqual(ids(visibles), [
    "c-ana-1",
    "c-paula-1",
    "c-paula-2",
    "c-viejo",
  ]);
  assert.equal(
    visibles.some((fila) => fila.id === "c-otro-negocio"),
    false,
    "una fila con otro negocio_id nunca se muestra",
  );
});

test("la empleada ve todo el negocio (no filtra por creado_por)", () => {
  assert.deepEqual(
    ids(clientesVisibles(clientes, empleada)),
    ["c-ana-1", "c-paula-1", "c-paula-2", "c-viejo"],
  );
});

test("la revendedora sólo ve los clientes que cargó ella", () => {
  const visibles = clientesVisibles(clientes, revendedora);
  assert.deepEqual(ids(visibles), ["c-ana-1"]);
  // Las filas viejas sin autor no son de nadie: la revendedora no las ve.
  assert.equal(esClienteVisible({ creado_por: null }, revendedora), false);
  assert.equal(esClienteVisible({ creado_por: "" }, revendedora), false);
  assert.equal(esClienteVisible({ creado_por: UUID_EMPLEADA }, revendedora), false);
  assert.equal(esClienteVisible({ creado_por: UUID_REVENDEDORA }, revendedora), true);
});

test("la revendedora tampoco ve un cliente suyo de otro negocio", () => {
  const ajeno = cliente("c-ana-b", UUID_REVENDEDORA, NEGOCIO_B);
  assert.equal(esClienteVisible(ajeno, revendedora), false);
  assert.deepEqual(clientesVisibles([ajeno], revendedora), []);
});

test("el superadmin no ve datos de ningún negocio", () => {
  const soporte = accesoDe("superadmin", {
    userId: "44444444-4444-4444-4444-444444444444",
    negocioId: null,
    nombreNegocio: null,
  });
  assert.deepEqual(clientesVisibles(clientes, soporte), []);
  assert.equal(esDelNegocio({ negocio_id: null }, soporte), false);
  assert.equal(esDelNegocio({ negocio_id: NEGOCIO_A }, soporte), false);
});

test("las filas con negocio_id nulo o ausente se toleran como legado", () => {
  assert.equal(esDelNegocio({ negocio_id: null }, admin), true);
  assert.equal(esDelNegocio({}, admin), true);
  assert.equal(esDelNegocio({ negocio_id: "" }, admin), true);
  assert.equal(esDelNegocio({ negocio_id: NEGOCIO_A }, admin), true);
  assert.equal(esDelNegocio({ negocio_id: NEGOCIO_B }, admin), false);
});

/* -------------------------------------------------------------------------- */
/* Ventas, cuotas y pagos                                                      */
/* -------------------------------------------------------------------------- */

test("idsVisibles devuelve los ids de los clientes que puede ver el rol", () => {
  assert.deepEqual([...idsVisibles(clientes, admin)].sort(), [
    "c-ana-1",
    "c-paula-1",
    "c-paula-2",
    "c-viejo",
  ]);
  assert.deepEqual([...idsVisibles(clientes, revendedora)], ["c-ana-1"]);
  assert.equal(idsVisibles(clientes, null).size, 0);
});

test("filtrarPorClientes deja ventas de clientes visibles y descarta el resto", () => {
  const ventas = [
    { id: "v1", cliente_id: "c-paula-1", negocio_id: NEGOCIO_A },
    { id: "v2", cliente_id: "c-ana-1", negocio_id: NEGOCIO_A },
    { id: "v3", cliente_id: "c-otro-negocio", negocio_id: NEGOCIO_B },
  ];
  const visibles = idsVisibles(clientes, revendedora);
  assert.deepEqual(
    filtrarPorClientes(ventas, visibles).map((venta) => venta.id),
    ["v2"],
  );
});

test("cuotas y pagos se filtran resolviendo venta → cliente", () => {
  const ventaACliente = new Map([
    ["v1", "c-paula-1"],
    ["v2", "c-ana-1"],
  ]);
  const cuotas = [
    { id: "q1", venta_id: "v1" },
    { id: "q2", venta_id: "v2" },
    { id: "q3", venta_id: "v-desconocida" },
  ];
  const pagos = [
    { id: "p1", venta_id: "v1" },
    { id: "p2", venta_id: "v2" },
  ];
  const visibles = idsVisibles(clientes, revendedora);
  assert.deepEqual(
    filtrarPorClientes(cuotas, visibles, ventaACliente).map((fila) => fila.id),
    ["q2"],
  );
  assert.deepEqual(
    filtrarPorClientes(pagos, visibles, ventaACliente).map((fila) => fila.id),
    ["p2"],
  );
  // Sin el mapa no se puede atribuir la cuota: se oculta (ante la duda, no).
  assert.deepEqual(filtrarPorClientes(cuotas, visibles), []);
});

test("filtrarPorNegocio deja pasar las filas sin negocio_id", () => {
  const filas = [
    { id: "ok", negocio_id: NEGOCIO_A },
    { id: "vieja", negocio_id: null },
    { id: "sin-campo" },
    { id: "ajena", negocio_id: NEGOCIO_B },
  ];
  assert.deepEqual(
    filtrarPorNegocio(filas, admin).map((fila) => fila.id),
    ["ok", "vieja", "sin-campo"],
  );
});

/* -------------------------------------------------------------------------- */
/* Motor de sincronización                                                    */
/* -------------------------------------------------------------------------- */

const equipo: EquipoSync = { userId: UUID_ADMIN, negocioId: NEGOCIO_A };

test("sync: una fila de la empleada del mismo negocio ES del equipo", () => {
  // Esta es LA regla que evita que el pull borre las ventas de la empleada
  // en el equipo de Paula: mismo negocio, otro user_id, misma libreta.
  assert.equal(
    perteneceAlEquipo(
      { user_id: UUID_EMPLEADA, negocio_id: NEGOCIO_A },
      equipo,
    ),
    true,
  );
  assert.equal(
    perteneceAlEquipo(
      { user_id: UUID_REVENDEDORA, negocio_id: NEGOCIO_A },
      equipo,
    ),
    true,
  );
  assert.equal(
    perteneceAlEquipo({ user_id: UUID_ADMIN, negocio_id: NEGOCIO_A }, equipo),
    true,
  );
});

test("sync: descarta filas de otro negocio y acepta las viejas sin negocio", () => {
  assert.equal(
    perteneceAlEquipo({ user_id: UUID_ADMIN, negocio_id: NEGOCIO_B }, equipo),
    false,
    "una fila de otro negocio nunca se mezcla",
  );
  assert.equal(
    perteneceAlEquipo({ user_id: UUID_ADMIN, negocio_id: null }, equipo),
    true,
  );
  assert.equal(perteneceAlEquipo({ user_id: UUID_ADMIN }, equipo), true);
  assert.equal(
    perteneceAlEquipo({ user_id: UUID_ADMIN, negocio_id: "" }, equipo),
    true,
  );
  assert.equal(perteneceAlEquipo(null, equipo), false);
  assert.equal(perteneceAlEquipo(undefined, equipo), false);
});

test("sync: sin negocio (modo legado) la pertenencia vuelve a ser por user_id", () => {
  const legado: EquipoSync = { userId: UUID_ADMIN, negocioId: null };
  assert.equal(perteneceAlEquipo({ user_id: UUID_ADMIN }, legado), true);
  assert.equal(
    perteneceAlEquipo({ user_id: UUID_ADMIN, negocio_id: NEGOCIO_A }, legado),
    true,
    "sin tenant no hay negocio contra el que comparar",
  );
  assert.equal(perteneceAlEquipo({ user_id: UUID_EMPLEADA }, legado), false);
});

/* -------------------------------------------------------------------------- */
/* Escritura                                                                   */
/* -------------------------------------------------------------------------- */

test("estamparTenencia estampa negocio y autoría del acceso", () => {
  const fila = estamparTenencia(
    { id: "x", user_id: "local-user", nombre: "Cliente" },
    admin,
  );
  assert.equal(fila.negocio_id, NEGOCIO_A);
  assert.equal(fila.user_id, UUID_ADMIN);
});

test("estamparTenencia prefiere el negocio del acceso y cae al del padre", () => {
  const conAcceso = estamparTenencia({ id: "x" }, revendedora, {
    negocio_id: NEGOCIO_B,
  });
  assert.equal(conAcceso.negocio_id, NEGOCIO_A, "manda el negocio del acceso");

  const legado = accesoDe("admin", { negocioId: null, fuente: "legado" });
  const conPadre = estamparTenencia({ id: "x" }, legado, {
    negocio_id: NEGOCIO_B,
  });
  assert.equal(conPadre.negocio_id, NEGOCIO_B, "sin acceso, manda el padre");

  const sinNada = estamparTenencia({ id: "x" }, legado);
  assert.equal(sinNada.negocio_id, null);
});

test("estamparTenencia respeta el negocio ya guardado en la fila", () => {
  const legado = accesoDe("admin", { negocioId: null, fuente: "legado" });
  const fila = estamparTenencia({ id: "x", negocio_id: NEGOCIO_B }, legado);
  assert.equal(fila.negocio_id, NEGOCIO_B);
});

test("estamparTenencia marca creado_por en clientes nuevos", () => {
  const alta = estamparTenencia(
    {
      id: "c",
      nombre: "Ana",
      telefono: null,
      direccion: null,
      notas: null,
      activo: true,
    },
    revendedora,
  );
  assert.equal(alta.creado_por, UUID_REVENDEDORA);
  assert.equal(alta.user_id, UUID_REVENDEDORA);
  assert.equal(alta.negocio_id, NEGOCIO_A);
});

test("estamparTenencia no roba la autoría de un cliente de otra persona", () => {
  const alta = estamparTenencia(
    { id: "c", nombre: "Ana", telefono: null, creado_por: UUID_REVENDEDORA },
    admin,
  );
  assert.equal(alta.creado_por, UUID_REVENDEDORA);
  // Pero sí deja constancia de quién la tocó/la subió.
  assert.equal(alta.user_id, UUID_ADMIN);
});

test("estamparTenencia no agrega creado_por a filas que no son clientes", () => {
  const producto = estamparTenencia(
    { id: "p", nombre: "Remera", stock_actual: 3 },
    revendedora,
  );
  assert.equal("creado_por" in producto, false);
  assert.equal(producto.negocio_id, NEGOCIO_A);
});

test("negocioParaEscritura prioriza al padre y cae al acceso", () => {
  assert.equal(negocioParaEscritura(admin, { negocio_id: NEGOCIO_B }), NEGOCIO_B);
  assert.equal(negocioParaEscritura(admin, { negocio_id: null }), NEGOCIO_A);
  assert.equal(negocioParaEscritura(admin, {}), NEGOCIO_A);
  assert.equal(negocioParaEscritura(admin), NEGOCIO_A);
  assert.equal(negocioParaEscritura(null, { negocio_id: NEGOCIO_B }), NEGOCIO_B);
  assert.equal(negocioParaEscritura(null), null);
  assert.equal(
    negocioParaEscritura(accesoDe("admin", { negocioId: null })),
    null,
  );
});

/* -------------------------------------------------------------------------- */
/* Plan 2.5 � dependencias de sync                                            */
/* -------------------------------------------------------------------------- */

test("clienteAptoParaVenta rechaza cliente inexistente u otro negocio", () => {
  const sinCliente = clienteAptoParaVenta(null, admin);
  assert.equal(sinCliente.ok, false);
  assert.equal(sinCliente.motivo, "no_existe");

  const mismoNegocio = clienteAptoParaVenta({ negocio_id: NEGOCIO_A }, admin);
  assert.equal(mismoNegocio.ok, true);

  const otroNegocio = clienteAptoParaVenta({ negocio_id: NEGOCIO_B }, admin);
  assert.equal(otroNegocio.ok, false);
  assert.equal(otroNegocio.motivo, "otro_negocio");

  // Fila legada sin negocio: se acepta y el acceso completa el tenant.
  assert.equal(clienteAptoParaVenta({ negocio_id: null }, admin).ok, true);
});

test("evaluarDependenciaHija decide subir, esperar o fallar", () => {
  assert.equal(
    evaluarDependenciaHija({
      padreEnNube: true,
      padreLocal: false,
      padreEnCola: false,
    }),
    "subir",
  );

  assert.equal(
    evaluarDependenciaHija({
      padreEnNube: false,
      padreLocal: true,
      padreEnCola: false,
    }),
    "esperar",
  );

  assert.equal(
    evaluarDependenciaHija({
      padreEnNube: false,
      padreLocal: false,
      padreEnCola: true,
    }),
    "esperar",
  );

  assert.equal(
    evaluarDependenciaHija({
      padreEnNube: false,
      padreLocal: false,
      padreEnCola: false,
    }),
    "fallar",
  );
});
