import { test } from "node:test";
import assert from "node:assert/strict";

import {
  crearReferenciaCobro,
  datosCobroDesdePlan,
  mensajeCobro,
  mensajeSolicitudCancelacion,
} from "../src/lib/cobroMensaje.ts";
import { parsePlanPro } from "../src/lib/planProDatos.ts";

const FILA = {
  negocio_id: "11111111-1111-1111-1111-111111111111",
  cupo_numero: 27,
  tramo: 2,
  precio_pactado_ars: "20000",
  precio_pactado_hasta: "2027-12-01T00:00:00.000Z",
  precio_origen: "escalonado",
  garantia_hasta: "2026-12-31T00:00:00.000Z",
  garantia_estado: "vigente",
  cancelado_en: null,
  fecha_visible_hasta: "2027-01-10T00:00:00.000Z",
  fecha_vencimiento: "2027-01-20T00:00:00.000Z",
  es_lifetime: false,
  negocios: [{ slug: "couture-boutique" }],
};

test("crea una referencia legible y estable por comercio y fecha", () => {
  assert.equal(
    crearReferenciaCobro({
      slug: "Couture Boutique",
      fecha: new Date("2026-12-11T12:00:00.000Z"),
    }),
    "GADU-COUTURE-BOUTIQUE-20261211",
  );

  assert.equal(
    crearReferenciaCobro({
      negocioId: "11111111-1111-1111-1111-111111111111",
      fecha: new Date("2026-01-02T00:00:00.000Z"),
    }),
    "GADU-11111111-20260102",
  );
});

test("la referencia no queda vacía si faltan slug e id", () => {
  assert.match(
    crearReferenciaCobro({ fecha: new Date("2026-12-11T00:00:00.000Z") }),
    /^GADU-COMERCIO-20261211$/,
  );
});

test("completa el mensaje con los datos del Plan Pro", () => {
  const plan = parsePlanPro(FILA, new Date("2026-12-20T00:00:00.000Z"));
  assert.ok(plan);

  const datos = datosCobroDesdePlan(plan, {
    comercio: "Couture Boutique",
    cuenta: "duena@test.local",
    alias: "paula.boutique",
    referencia: "GADU-COUTURE-BOUTIQUE-20261211",
    garantia: true,
    sinPermanencia: true,
  });

  const mensaje = mensajeCobro(datos);
  assert.match(mensaje, /Comercio: Couture Boutique \(couture-boutique\)/);
  assert.match(mensaje, /Cuenta: duena@test\.local/);
  assert.match(mensaje, /Cupo: #27 · Tramo 2/);
  assert.match(mensaje, /Monto: .*20\.000/);
  assert.match(mensaje, /Alias: paula\.boutique/);
  assert.match(mensaje, /Referencia: GADU-COUTURE-BOUTIQUE-20261211/);
  assert.match(mensaje, /Garantía: 20 días/);
  assert.match(mensaje, /Sin permanencia/);
});

test("el pedido de cancelación conserva el acceso hasta el fin visible", () => {
  const mensaje = mensajeSolicitudCancelacion({
    comercio: "Couture Boutique",
    cupo: 27,
    accesoHasta: "10/01/2027",
  });
  assert.match(mensaje, /Comercio: Couture Boutique \(cupo #27\)/);
  assert.match(mensaje, /mantengo el acceso hasta el 10\/01\/2027/);
  assert.match(mensaje, /no se renueva automáticamente/);
});
