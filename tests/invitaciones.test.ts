import { test } from "node:test";
import assert from "node:assert/strict";

import {
  esTokenInvitacion,
  etiquetaRolInvitacion,
  linkInvitacion,
  linkWhatsAppInvitacion,
  mensajeErrorInvitacion,
  mensajeWhatsAppInvitacion,
  normalizarToken,
} from "../src/lib/invitaciones.ts";

const TOKEN = "11111111-2222-4333-8444-555555555555";

test("valida y normaliza el token de invitación", () => {
  assert.equal(esTokenInvitacion(TOKEN), true);
  assert.equal(esTokenInvitacion(TOKEN.toUpperCase()), true);
  assert.equal(esTokenInvitacion("no-es-un-token"), false);
  assert.equal(esTokenInvitacion(""), false);
  assert.equal(normalizarToken(`  ${TOKEN.toUpperCase()}  `), TOKEN);
  assert.equal(normalizarToken("abc"), null);
});

test("arma el link absoluto con el origen de la app", () => {
  assert.equal(
    linkInvitacion(TOKEN, "https://paula-m-control-app.vercel.app"),
    `https://paula-m-control-app.vercel.app/invitacion/${TOKEN}`,
  );
  // Sin origen (o con basura) devuelve la ruta interna: nunca un link roto.
  assert.equal(linkInvitacion(TOKEN), `/invitacion/${TOKEN}`);
  assert.equal(
    linkInvitacion(TOKEN, "javascript:alert(1)"),
    `/invitacion/${TOKEN}`,
  );
  assert.equal(linkInvitacion("invalido", "https://x.test"), "");
});

test("mensaje de WhatsApp con el nombre del negocio", () => {
  const link = `https://app.test/invitacion/${TOKEN}`;
  const mensaje = mensajeWhatsAppInvitacion("Paula M Control", link);
  assert.match(mensaje, /Aceptá la invitación/);
  assert.match(mensaje, /Paula M Control/);
  assert.ok(mensaje.includes(link));

  const sinNombre = mensajeWhatsAppInvitacion(null, link);
  assert.match(sinNombre, /mi equipo/);
  assert.ok(!sinNombre.includes("de null"));
});

test("link de WhatsApp escapa el mensaje", () => {
  const url = linkWhatsAppInvitacion("Paula M Control", "https://app.test/invitacion/x");
  assert.ok(url.startsWith("https://wa.me/?text="));
  const texto = decodeURIComponent(url.split("text=")[1]);
  assert.match(texto, /Paula M Control/);
});

test("etiquetas y errores de invitación", () => {
  assert.equal(etiquetaRolInvitacion("empleado"), "Empleada");
  assert.equal(etiquetaRolInvitacion("revendedor"), "Revendedora");
  assert.equal(etiquetaRolInvitacion(null), "Invitada");

  assert.match(mensajeErrorInvitacion("ya_usada"), /ya fue usada/i);
  assert.match(mensajeErrorInvitacion("email_no_coincide"), /otro correo/i);
  assert.match(mensajeErrorInvitacion("token_invalido"), /no es válido/i);
  assert.match(mensajeErrorInvitacion("sin_sql"), /fase6/i);
  assert.match(mensajeErrorInvitacion("cualquier_cosa"), /No pudimos aceptar/i);
});
