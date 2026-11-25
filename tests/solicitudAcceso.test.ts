import { test } from "node:test";
import assert from "node:assert/strict";

import {
  SOLICITUD_VACIA,
  deserializarSolicitud,
  idSolicitudPendiente,
  normalizarSolicitud,
  normalizarTrabajos,
  normalizarWhatsapp,
  descripcionRubro,
  serializarSolicitud,
  validarSolicitud,
  whatsappValido,
  type DatosSolicitud,
} from "../src/lib/solicitudAcceso.ts";

/**
 * Contrato del formulario previo al registro (lead) y de su borrador local.
 * No toca Supabase: la RPC se prueba aparte cuando la Fase 75 esté aplicada.
 */

const COMPLETA: DatosSolicitud = {
  nombre: "Paula Gómez",
  whatsapp: "11 5555-4444",
  negocioNombre: "Couture Boutique",
  rubro: "ropa",
  rubroOtro: "",
  equipo: "2-5",
  trabajoActual: ["cuaderno", "whatsapp"],
  aceptaPrueba: true,
};

test("el WhatsApp se normaliza a dígitos y valida 8..15", () => {
  assert.equal(normalizarWhatsapp("+54 9 11 5555-4444"), "5491155554444");
  assert.equal(normalizarWhatsapp("abc"), "");

  assert.equal(whatsappValido("1155554444"), true);
  assert.equal(whatsappValido("1234567"), false, "7 dígitos no alcanzan");
  assert.equal(
    whatsappValido("1234567890123456"),
    false,
    "16 dígitos se rechazan",
  );
  assert.equal(whatsappValido("11 5555-4444"), true);
});

test("la solicitud vacía falla con un error por campo", () => {
  const resultado = validarSolicitud(SOLICITUD_VACIA);
  assert.equal(resultado.ok, false);
  assert.deepEqual(
    Object.keys(resultado.errores).sort(),
    [
      "aceptaPrueba",
      "equipo",
      "negocioNombre",
      "nombre",
      "rubro",
      "trabajoActual",
      "whatsapp",
    ],
  );
});

test("la solicitud completa pasa la validación", () => {
  const resultado = validarSolicitud(COMPLETA);
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.errores, {});
});

test("sin consentimiento no se habilita el registro", () => {
  const resultado = validarSolicitud({ ...COMPLETA, aceptaPrueba: false });
  assert.equal(resultado.ok, false);
  assert.ok(resultado.errores.aceptaPrueba);
});

test("rubro y equipo deben ser opciones conocidas", () => {
  const rubroInvalido = validarSolicitud({
    ...COMPLETA,
    rubro: "joyas" as DatosSolicitud["rubro"],
  });
  assert.ok(rubroInvalido.errores.rubro);

  const equipoInvalido = validarSolicitud({
    ...COMPLETA,
    equipo: "20" as DatosSolicitud["equipo"],
  });
  assert.ok(equipoInvalido.errores.equipo);
});

test("los trabajos se deduplican y respetan el tope", () => {
  assert.deepEqual(
    normalizarTrabajos(["whatsapp", "whatsapp", "planilla", "otro"]),
    ["whatsapp", "planilla"],
  );
  assert.deepEqual(normalizarTrabajos(["whatsapp"]), ["whatsapp"]);
  assert.deepEqual(normalizarTrabajos([]), []);
  assert.equal(normalizarTrabajos("no-es-array").length, 0);
});

test("normaliza texto: recorta, colapsa espacios y quita etiquetas", () => {
  const normalizada = normalizarSolicitud({
    ...COMPLETA,
    nombre: "  Paula   <b>Gómez</b>  ",
    negocioNombre: "  Couture    Boutique ",
    whatsapp: "+54 9 11 5555 4444",
  });

  assert.equal(normalizada.nombre, "Paula b Gómez /b");
  assert.equal(normalizada.negocioNombre, "Couture Boutique");
  assert.equal(normalizada.whatsapp, "5491155554444");
});

test("rubro otro exige el detalle y no se guarda si eligen otro rubro", () => {
  const sinDetalle = validarSolicitud({
    ...COMPLETA,
    rubro: "otro",
    rubroOtro: " ",
  });
  assert.equal(sinDetalle.ok, false);
  assert.ok(sinDetalle.errores.rubroOtro);

  const conDetalle = validarSolicitud({
    ...COMPLETA,
    rubro: "otro",
    rubroOtro: "Kiosco y bebidas",
  });
  assert.equal(conDetalle.ok, true);

  const datosOtro: DatosSolicitud = {
    ...COMPLETA,
    rubro: "otro",
    rubroOtro: "Kiosco y bebidas",
  };
  assert.equal(descripcionRubro(datosOtro), "Otro: Kiosco y bebidas");

  const normalizada = normalizarSolicitud({
    ...COMPLETA,
    rubro: "ropa",
    rubroOtro: "Kiosco",
  });
  assert.equal(normalizada.rubroOtro, "");
});

test("el borrador conserva el detalle del rubro", () => {
  const crudo = serializarSolicitud({
    ...COMPLETA,
    rubro: "otro",
    rubroOtro: "Ferretería",
  });
  const reconstruido = deserializarSolicitud(crudo);
  assert.equal(reconstruido?.rubro, "otro");
  assert.equal(reconstruido?.rubroOtro, "Ferretería");
});

test("el borrador guarda los datos pero nunca el consentimiento", () => {
  const crudo = serializarSolicitud(COMPLETA);
  const reconstruido = deserializarSolicitud(crudo);

  assert.ok(reconstruido);
  assert.equal(reconstruido?.nombre, "Paula Gómez");
  assert.equal(reconstruido?.negocioNombre, "Couture Boutique");
  assert.equal(reconstruido?.idNube, null);
  assert.equal(
    reconstruido?.aceptaPrueba,
    false,
    "el consentimiento se vuelve a pedir siempre",
  );
});

test("el borrador conserva el id de la solicitud en la nube", () => {
  const crudo = serializarSolicitud(COMPLETA, "11111111-2222-3333-4444-555555555555");
  const reconstruido = deserializarSolicitud(crudo);
  assert.equal(
    reconstruido?.idNube,
    "11111111-2222-3333-4444-555555555555",
  );
});

test("un borrador roto o incompleto no inventa datos", () => {
  assert.equal(deserializarSolicitud(null), null);
  assert.equal(deserializarSolicitud(""), null);
  assert.equal(deserializarSolicitud("{"), null);
  assert.equal(deserializarSolicitud("[]"), null);
  assert.equal(
    deserializarSolicitud(
      JSON.stringify({ nombre: "Paula", whatsapp: "123", negocioNombre: "" }),
    ),
    null,
  );
});

test("serializar acepta datos parciales sin romper", () => {
  const crudo = serializarSolicitud(SOLICITUD_VACIA);
  assert.equal(deserializarSolicitud(crudo), null);
});

test("idSolicitudPendiente sólo devuelve ids válidos y recortados", () => {
  const conId = deserializarSolicitud(
    serializarSolicitud(COMPLETA, " 11111111-2222-3333-4444-555555555555 "),
  );
  assert.equal(
    idSolicitudPendiente(conId),
    "11111111-2222-3333-4444-555555555555",
  );

  const sinId = deserializarSolicitud(serializarSolicitud(COMPLETA));
  assert.equal(sinId?.idNube, null);
  assert.equal(idSolicitudPendiente(sinId), null);
  assert.equal(idSolicitudPendiente(null), null);
  assert.equal(idSolicitudPendiente(undefined), null);
  assert.equal(idSolicitudPendiente({ ...COMPLETA, idNube: "   " }), null);
});
