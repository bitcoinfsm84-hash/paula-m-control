import { test } from "node:test";
import assert from "node:assert/strict";

import {
  filtrarNegocios,
  filtrarPorEstado,
  limpiarMotivoFounder,
  mensajeErrorPlan,
  mensajeErrorSaldo,
  mensajeReciboPago,
  nombreArchivoRecibo,
  numeroRecibo,
  parsearMontoUsd,
  pareceFaltaSql,
  textoMotivoBloqueo,
  textoUso,
  validarComprobante,
  validarMontoArs,
  validarPlanFormulario,
  type NegocioBuscable,
  type NegocioFiltrable,
} from "../src/components/superadmin/suscripciones/panelHelpers.ts";

/**
 * Helpers puros del panel de suscripciones (Fase 4).
 *
 * No repiten los tests de `src/lib/suscripcion*.ts`: acá se cubre lo propio del
 * panel (búsqueda, validaciones de formulario, textos del recibo y errores).
 */

function negocio(
  nombreNegocio: string,
  slug: string,
  email: string,
  nombreDueno: string,
): NegocioBuscable {
  return {
    nombreNegocio,
    slug,
    dueno: { email, nombre: nombreDueno },
  };
}

const NEGOCIOS: NegocioBuscable[] = [
  negocio("Couture Boutique", "couture-boutique", "paula@gmail.com", "Paula M"),
  negocio("Diseño Ñandú", "diseno-nandu", "ana@test.com", "Ana Gómez"),
];

test("filtrarNegocios busca por negocio, slug y dueño sin acentos ni mayúsculas", () => {
  assert.equal(filtrarNegocios(NEGOCIOS, "").length, 2);
  assert.equal(filtrarNegocios(NEGOCIOS, "   ").length, 2);

  assert.deepEqual(
    filtrarNegocios(NEGOCIOS, "COUTURE").map((fila) => fila.slug),
    ["couture-boutique"],
  );
  // El usuario escribe sin acentos y el negocio tiene Ñ/á.
  assert.deepEqual(
    filtrarNegocios(NEGOCIOS, "diseno").map((fila) => fila.slug),
    ["diseno-nandu"],
  );
  assert.deepEqual(
    filtrarNegocios(NEGOCIOS, "ñandú").map((fila) => fila.slug),
    ["diseno-nandu"],
  );
  // Email y nombre del dueño también son buscables.
  assert.deepEqual(
    filtrarNegocios(NEGOCIOS, "ana@test").map((fila) => fila.slug),
    ["diseno-nandu"],
  );
  assert.deepEqual(
    filtrarNegocios(NEGOCIOS, "Paula").map((fila) => fila.slug),
    ["couture-boutique"],
  );
  assert.equal(filtrarNegocios(NEGOCIOS, "inexistente").length, 0);
});

test("filtrarNegocios no muta la lista original", () => {
  const copia = NEGOCIOS.map((fila) => ({ ...fila }));
  const resultado = filtrarNegocios(NEGOCIOS, "couture");
  resultado.reverse();

  assert.deepEqual(NEGOCIOS, copia);
});

test("parsearMontoUsd acepta coma, punto y símbolos de dólar", () => {
  assert.equal(parsearMontoUsd("12,50"), 12.5);
  assert.equal(parsearMontoUsd("12.50"), 12.5);
  assert.equal(parsearMontoUsd("US$ 7"), 7);
  assert.equal(parsearMontoUsd(" $ 10 "), 10);
  assert.equal(parsearMontoUsd(25), 25);

  assert.ok(Number.isNaN(parsearMontoUsd("")));
  assert.ok(Number.isNaN(parsearMontoUsd("   ")));
  assert.ok(Number.isNaN(parsearMontoUsd("abc")));
  assert.ok(Number.isNaN(parsearMontoUsd(null)));
});

test("validarMontoArs exige un monto en pesos mayor a 0", () => {
  assert.deepEqual(validarMontoArs("15"), { ok: true, monto: 15 });
  assert.deepEqual(validarMontoArs("15,999"), { ok: true, monto: 16 });

  const vacio = validarMontoArs("");
  assert.equal(vacio.ok, false);
  assert.match(vacio.error ?? "", /monto/i);

  const cero = validarMontoArs("0");
  assert.equal(cero.ok, false);
  assert.match(cero.error ?? "", /mayor a 0/);

  const negativo = validarMontoArs("-5");
  assert.equal(negativo.ok, false);

  const texto = validarMontoArs("diez");
  assert.equal(texto.ok, false);
});

test("el comprobante es opcional; si viene, tiene que ser http(s)", () => {
  assert.deepEqual(validarComprobante(""), { ok: true, url: null });
  assert.deepEqual(validarComprobante("   "), { ok: true, url: null });
  assert.deepEqual(validarComprobante("https://drive.google.com/x"), {
    ok: true,
    url: "https://drive.google.com/x",
  });
  assert.deepEqual(validarComprobante(" http://foto.test/a.png "), {
    ok: true,
    url: "http://foto.test/a.png",
  });

  const ftp = validarComprobante("ftp://archivo.test/a.png");
  assert.equal(ftp.ok, false);
  assert.match(ftp.error ?? "", /http/);

  const roto = validarComprobante("no-es-un-link");
  assert.equal(roto.ok, false);
});

test("validarPlanFormulario normaliza y rechaza valores negativos", () => {
  const valido = validarPlanFormulario({
    nombre: "  Emprendedor ",
    precioUsd: "7,50",
    limiteEmpleados: "1",
    limiteRevendedores: "2",
    diasDuracion: "30",
  });
  assert.equal(valido.ok, true);
  assert.deepEqual(valido.plan, {
    nombre: "Emprendedor",
    codigo: "emprendedor",
    precioUsd: 7.5,
    limiteEmpleados: 1,
    limiteRevendedores: 2,
    limiteProductos: 30,
    liberaLanding: false,
    temasLanding: [],
    disenosLanding: [],
    diasDuracion: 30,
  });

  const gratis = validarPlanFormulario({
    nombre: "Freemium",
    codigo: "freemium",
    precioUsd: "0",
    limiteEmpleados: "1",
    limiteRevendedores: "1",
    limiteProductos: "30",
    diasDuracion: "30",
  });
  assert.equal(gratis.ok, true);
  assert.equal(gratis.plan?.codigo, "freemium");
  assert.equal(gratis.plan?.precioUsd, 0);

  const gratisConPrecio = validarPlanFormulario({
    nombre: "Freemium",
    codigo: "freemium",
    precioUsd: "100",
    limiteEmpleados: "1",
    limiteRevendedores: "1",
    diasDuracion: "30",
  });
  assert.equal(gratisConPrecio.ok, false);
  assert.match(gratisConPrecio.error ?? "", /Freemium.*precio 0/i);

  const pagoGratis = validarPlanFormulario({
    nombre: "Pro",
    codigo: "pro",
    precioUsd: "0",
    limiteEmpleados: "1",
    limiteRevendedores: "1",
    diasDuracion: "30",
  });
  assert.equal(pagoGratis.ok, false);
  assert.match(pagoGratis.error ?? "", /solo el plan Freemium/i);

  // Los límites se truncan a enteros; el precio se redondea a centavos.
  const truncado = validarPlanFormulario({
    nombre: "Pro",
    precioUsd: "9.999",
    limiteEmpleados: "2.9",
    limiteRevendedores: "3",
    diasDuracion: "30",
  });
  assert.equal(truncado.plan?.precioUsd, 10);
  assert.equal(truncado.plan?.limiteEmpleados, 2);

  const casos: Array<
    [Partial<Parameters<typeof validarPlanFormulario>[0]>, RegExp]
  > = [
    [{ nombre: "A" }, /nombre/i],
    [{ precioUsd: "-1" }, /precio/i],
    [{ precioUsd: "abc" }, /precio/i],
    [{ limiteEmpleados: "-1" }, /empleadas/i],
    [{ limiteRevendedores: "abc" }, /revendedoras/i],
    [{ diasDuracion: "0" }, /duración/i],
  ];

  for (const [cambio, patron] of casos) {
    const resultado = validarPlanFormulario({
      nombre: "Plan",
      precioUsd: "7",
      limiteEmpleados: "1",
      limiteRevendedores: "1",
      diasDuracion: "30",
      ...cambio,
    });
    assert.equal(resultado.ok, false, JSON.stringify(cambio));
    assert.match(resultado.error ?? "", patron);
  }
});

test("pareceFaltaSql detecta tablas/funciones inexistentes de la Fase 4", () => {
  assert.equal(pareceFaltaSql('relation "public.planes" does not exist'), true);
  assert.equal(
    pareceFaltaSql(
      "Could not find the table 'public.planes' in the schema cache",
    ),
    true,
  );
  assert.equal(pareceFaltaSql("duplicate key value violates unique constraint"), false);
  assert.equal(pareceFaltaSql(""), false);
  assert.equal(pareceFaltaSql(null), false);
});

test("mensajeErrorSaldo traduce los motivos de la RPC", () => {
  assert.match(mensajeErrorSaldo("no_superadmin"), /superadmin/i);
  assert.match(mensajeErrorSaldo("monto_invalido"), /monto/i);
  assert.match(mensajeErrorSaldo("no_existe"), /negocio/i);
  assert.match(mensajeErrorSaldo("sin_sql"), /Fase 4/);
  assert.match(mensajeErrorSaldo("error"), /Probá de nuevo/);
  assert.match(mensajeErrorSaldo(undefined), /Probá de nuevo/);
});

test("mensajeErrorPlan no deja pasar detalles técnicos largos", () => {
  assert.match(
    mensajeErrorPlan("El precio no puede ser negativo."),
    /precio/i,
  );
  assert.match(mensajeErrorPlan('relation "public.planes" does not exist'), /Fase 4/);
  assert.match(mensajeErrorPlan(""), /Probá de nuevo/);
  // Un error crudo de PostgREST (largo/con llaves) se reemplaza.
  assert.doesNotMatch(
    mensajeErrorPlan('{"code":"PGRST301","details":"JWT expired","hint":null}'),
    /PGRST301/,
  );
});

test("textoMotivoBloqueo solo describe bloqueos reales", () => {
  assert.equal(textoMotivoBloqueo("vencida"), "Suscripción vencida");
  assert.equal(textoMotivoBloqueo("sin_saldo"), "Sin saldo prepago");
  assert.equal(textoMotivoBloqueo("sin_suscripcion"), "Sin suscripción");
  assert.equal(textoMotivoBloqueo("ok"), null);
  assert.equal(textoMotivoBloqueo(undefined), null);
});

test("textoUso pluraliza el equipo del negocio", () => {
  assert.equal(
    textoUso({ administradores: 1, empleados: 0, revendedores: 2 }),
    "1 admin · 0 empleadas · 2 revendedoras",
  );
  assert.equal(
    textoUso({ administradores: 2, empleados: 1, revendedores: 1 }),
    "2 admins · 1 empleada · 1 revendedora",
  );
});

test("mensajeReciboPago arma el texto de WhatsApp con negocio, monto y saldo", () => {
  const texto = mensajeReciboPago({
    negocioNombre: "Couture Boutique",
    monto: 12,
    saldoDisponible: 42,
    fechaVencimiento: "2026-12-14T00:00:00.000Z",
    planNombre: "Emprendedor",
  });

  assert.match(texto, /Couture Boutique/);
  assert.match(texto, /\$/);
  assert.doesNotMatch(texto, /US\$/);
  assert.match(texto, /Saldo disponible/);
  assert.match(texto, /Próximo vencimiento/);
  assert.match(texto, /Emprendedor/);
  assert.match(texto, /GADU Control/);

  const sinExtras = mensajeReciboPago({
    negocioNombre: "Kiosco",
    monto: 5,
    saldoDisponible: 5,
  });
  assert.doesNotMatch(sinExtras, /Próximo vencimiento/);
  assert.doesNotMatch(sinExtras, /Plan:/);
});

test("numeroRecibo es estable y legible", () => {
  const fecha = new Date(2026, 10, 14, 15, 30);
  assert.equal(
    numeroRecibo(fecha, "99999999-9999-4999-8999-999999999999"),
    "PM-20261114-9999",
  );
  assert.equal(numeroRecibo(fecha, ""), "PM-20261114-0000");
});

test("nombreArchivoRecibo limpia el slug y cae a 'negocio'", () => {
  assert.equal(
    nombreArchivoRecibo("Couture Boutique", "PM-20261114-9999"),
    "recibo-couture-boutique-PM-20261114-9999.png",
  );
  assert.equal(
    nombreArchivoRecibo(null, "PM-20261114-0000"),
    "recibo-negocio-PM-20261114-0000.png",
  );
});

/* -------------------------------------------------------------------------- */
/* Fase B — Founders                                                          */
/* -------------------------------------------------------------------------- */

function filtrable(
  esLifetime: boolean,
  estadoEfectivo: string,
  bloqueada = false,
): NegocioFiltrable {
  return { suscripcion: { esLifetime, estadoEfectivo, bloqueada } };
}

const LISTA_FILTRO: NegocioFiltrable[] = [
  filtrable(false, "activo"),
  filtrable(false, "trial"),
  filtrable(false, "vencido", true),
  filtrable(true, "activo"),
];

test("filtrarPorEstado separa Founders del ciclo de cobro", () => {
  assert.equal(filtrarPorEstado(LISTA_FILTRO, "todos").length, 4);
  assert.equal(filtrarPorEstado(LISTA_FILTRO, null).length, 4);
  assert.equal(filtrarPorEstado(LISTA_FILTRO, "founder").length, 1);
  assert.equal(filtrarPorEstado(LISTA_FILTRO, "activo").length, 1);
  assert.equal(filtrarPorEstado(LISTA_FILTRO, "trial").length, 1);
  assert.equal(filtrarPorEstado(LISTA_FILTRO, "vencido").length, 1);
  assert.equal(filtrarPorEstado(LISTA_FILTRO, "bloqueado").length, 1);

  // Un Founder activo NO cuenta como "activo" que factura.
  const soloFounder = [filtrable(true, "activo")];
  assert.equal(filtrarPorEstado(soloFounder, "activo").length, 0);
  assert.equal(filtrarPorEstado(soloFounder, "bloqueado").length, 0);

  // No muta la lista original.
  const copia = [...LISTA_FILTRO];
  filtrarPorEstado(LISTA_FILTRO, "founder");
  assert.deepEqual(LISTA_FILTRO, copia);
});

test("limpiarMotivoFounder normaliza y recorta a 280 caracteres", () => {
  assert.equal(limpiarMotivoFounder("  Clienta   fundadora  "), "Clienta fundadora");
  assert.equal(limpiarMotivoFounder(""), null);
  assert.equal(limpiarMotivoFounder(null), null);
  assert.equal(limpiarMotivoFounder(undefined), null);
  assert.equal(limpiarMotivoFounder("   "), null);

  // Los controles se reemplazan por espacio (higiene; React escapa igual).
  assert.equal(limpiarMotivoFounder("a\u0000b\u001fc"), "a b c");

  const largo = "x".repeat(400);
  assert.equal(limpiarMotivoFounder(largo)?.length, 280);
});

test("mensajeErrorSaldo explica el caso Founder", () => {
  assert.match(mensajeErrorSaldo("es_founder"), /Founder/);
  assert.match(mensajeErrorSaldo("es_founder"), /licencia/i);
  // Sigue existiendo el fallback genérico.
  assert.match(mensajeErrorSaldo("otro"), /Probá de nuevo/);
});
