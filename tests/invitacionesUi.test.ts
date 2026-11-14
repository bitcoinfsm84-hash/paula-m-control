import { test } from "node:test";
import assert from "node:assert/strict";

import {
  datosInvitacionCreada,
  resolverLinkInvitacion,
  resolverLinkPendiente,
} from "../src/app/admin/equipo/invitacionesUi.ts";

/**
 * Helpers puros de la UI de invitaciones por link (Fase 6).
 *
 * No repiten `tests/invitaciones.test.ts` (helpers del Lead): acá se cubre la
 * decisión del modal y la resolución del link del panel de equipo.
 */

const TOKEN = "11111111-2222-4333-8444-555555555555";

test("resolverLinkInvitacion arma el link con el origen actual (localhost en dev)", () => {
  assert.equal(
    resolverLinkInvitacion(TOKEN, "http://localhost:3000", null),
    `http://localhost:3000/invitacion/${TOKEN}`,
  );
  assert.equal(
    resolverLinkInvitacion(TOKEN, "https://paula-m-control-app.vercel.app", null),
    `https://paula-m-control-app.vercel.app/invitacion/${TOKEN}`,
  );
  // Sin origen válido cae a una ruta relativa (sigue sirviendo dentro de la app).
  assert.equal(
    resolverLinkInvitacion(TOKEN, null, null),
    `/invitacion/${TOKEN}`,
  );
  // El token se normaliza (mayúsculas/espacios).
  assert.equal(
    resolverLinkInvitacion(`  ${TOKEN.toUpperCase()}  `, "https://app.test", null),
    `https://app.test/invitacion/${TOKEN}`,
  );
});

test("resolverLinkInvitacion usa el link del servidor si el token no sirve", () => {
  const servidor = `https://paula-m-control-app.vercel.app/invitacion/${TOKEN}`;
  assert.equal(
    resolverLinkInvitacion("token-roto", "http://localhost:3000", servidor),
    servidor,
  );
  assert.equal(resolverLinkInvitacion(null, "http://localhost:3000", servidor), servidor);
  assert.equal(resolverLinkInvitacion("token-roto", null, "  "), "");
  assert.equal(resolverLinkInvitacion(undefined, undefined, undefined), "");
});

test("datosInvitacionCreada abre el modal solo para invitaciones pendientes", () => {
  const datos = datosInvitacionCreada({
    resultado: {
      ok: true,
      pendiente: true,
      token: TOKEN,
      email: "nueva@gmail.com",
      rol: "revendedor",
      nombreNegocio: "Couture Boutique",
    },
    correoPedido: "nueva@gmail.com",
    rolPedido: "empleado",
    origen: "http://localhost:3000",
  });

  assert.deepEqual(datos, {
    email: "nueva@gmail.com",
    rol: "revendedor",
    link: `http://localhost:3000/invitacion/${TOKEN}`,
    nombreNegocio: "Couture Boutique",
  });
});

test("datosInvitacionCreada completa email/rol con lo que se pidió", () => {
  const datos = datosInvitacionCreada({
    resultado: {
      ok: true,
      pendiente: true,
      token: TOKEN,
      email: null,
      rol: null,
      nombreNegocio: null,
    },
    correoPedido: "  persona@gmail.com ",
    rolPedido: "empleado",
    origen: "http://localhost:3000",
  });

  assert.equal(datos?.email, "persona@gmail.com");
  assert.equal(datos?.rol, "empleado");
  assert.equal(datos?.nombreNegocio, null);
});

test("datosInvitacionCreada no abre modal para un correo existente", () => {
  // Correo que ya tiene cuenta: `pendiente` es false/undefined → aviso normal.
  assert.equal(
    datosInvitacionCreada({
      resultado: {
        ok: true,
        pendiente: false,
        token: null,
        email: "empleada@test.local",
        rol: "empleado",
      },
      correoPedido: "empleada@test.local",
      rolPedido: "empleado",
      origen: "http://localhost:3000",
    }),
    null,
  );

  assert.equal(
    datosInvitacionCreada({
      resultado: { ok: false, motivo: "no_existe" },
      correoPedido: "x@gmail.com",
      rolPedido: "empleado",
      origen: "http://localhost:3000",
    }),
    null,
  );
});

test("datosInvitacionCreada usa el link del servidor si el token no es válido", () => {
  const servidor = "https://paula-m-control-app.vercel.app/invitacion/abc";
  const datos = datosInvitacionCreada({
    resultado: {
      ok: true,
      pendiente: true,
      token: "token-invalido",
      linkInvitacion: servidor,
      email: "nueva@gmail.com",
      rol: "empleado",
    },
    correoPedido: "nueva@gmail.com",
    rolPedido: "empleado",
    origen: "http://localhost:3000",
  });

  assert.equal(datos?.link, servidor);
});

test("datosInvitacionCreada no abre modal si no hay ningún link", () => {
  assert.equal(
    datosInvitacionCreada({
      resultado: {
        ok: true,
        pendiente: true,
        token: null,
        linkInvitacion: "",
        email: "nueva@gmail.com",
        rol: "empleado",
      },
      correoPedido: "nueva@gmail.com",
      rolPedido: "empleado",
      origen: "http://localhost:3000",
    }),
    null,
  );
});

test("resolverLinkPendiente arma el link de la lista de pendientes", () => {
  assert.equal(
    resolverLinkPendiente(
      { token: TOKEN, linkInvitacion: null },
      "http://localhost:3000",
    ),
    `http://localhost:3000/invitacion/${TOKEN}`,
  );

  const servidor = `https://app.test/invitacion/${TOKEN}`;
  assert.equal(
    resolverLinkPendiente(
      { token: "roto", linkInvitacion: servidor },
      "http://localhost:3000",
    ),
    servidor,
  );

  assert.equal(resolverLinkPendiente({ token: null }, null), null);
  assert.equal(
    resolverLinkPendiente({ token: TOKEN }, ""),
    `/invitacion/${TOKEN}`,
  );
});
