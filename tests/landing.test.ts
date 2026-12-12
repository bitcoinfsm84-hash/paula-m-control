import { test } from "node:test";
import assert from "node:assert/strict";

import {
  LANDING_VACIA,
  agregarEstadoHorario,
  agregarHorario,
  agregarTurnoHorario,
  aplicarAtajoHorario,
  descripcionLanding,
  esHostTurnosConocido,
  landingCompleta,
  linkWhatsappLanding,
  linkWhatsappProductoLanding,
  linkConsultaWhatsApp,
  mensajeConsultaLanding,
  mensajeLanding,
  mensajeProductoLanding,
  normalizarDestacados,
  normalizarGaleria,
  normalizarLandingConfig,
  normalizarPreguntasFrecuentes,
  normalizarTiposConsulta,
  resumenHorarios,
  urlFacebook,
  urlInstagram,
  urlReservasLanding,
  urlTikTok,
  urlMapaEmbedLanding,
  urlMapaLanding,
  urlSegura,
} from "../src/lib/landing.ts";
import {
  cssVarsTemaLanding,
  disenosPermitidos,
  muestraTemaLanding,
  normalizarDisenoLanding,
  normalizarTemaLanding,
  temasPermitidos,
} from "../src/lib/landingTemas.ts";

/**
 * Contrato de la landing del comercio: saneamiento de datos del formulario,
 * redes, productos destacados y mensajes limpios de WhatsApp (sin link).
 */

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

test("normaliza URLs sólo http(s)", () => {
  assert.equal(urlSegura("https://cdn.test/foto.jpg"), "https://cdn.test/foto.jpg");
  assert.equal(urlSegura("http://cdn.test/foto.jpg"), "http://cdn.test/foto.jpg");
  assert.equal(urlSegura("javascript:alert(1)"), "");
  assert.equal(urlSegura("data:image/png;base64,xx"), "");
  assert.equal(urlSegura(""), "");
});

test("la portada puede ser una imagen data URL comprimida", () => {
  const data = "data:image/jpeg;base64,AAAA";
  assert.equal(urlSegura(data, 100, true), data);
  assert.equal(urlSegura(data, 100, false), "");
  assert.equal(urlSegura("data:text/html;base64,AAAA", 100, true), "");
});

test("los atajos de horarios respetan la edición manual", () => {
  assert.equal(
    aplicarAtajoHorario("Lun a Vie · 9 a 19 hs", "lun-sab"),
    "Lun a Sáb · 9 a 19 hs",
  );
  assert.equal(
    aplicarAtajoHorario("Lun a Vie · 9 a 19 hs", "16-20"),
    "Lun a Vie · 16 a 20 hs",
  );
  assert.equal(aplicarAtajoHorario("", "corrido"), "Lun a Vie · Corrido");
  assert.match(
    aplicarAtajoHorario("", "manana-tarde"),
    /09:00–13:00 y 16:00–20:00/,
  );
  assert.equal(aplicarAtajoHorario("", "24hs"), "24 hs");
  assert.equal(aplicarAtajoHorario("", "cerrado"), "Cerrado");
  assert.equal(
    resumenHorarios("Lun a Vie · Mañana · Sábado"),
    "Lun a Vie\nMañana\nSábado",
  );
});

test("suma sábado, domingo y feriados sin pisar el horario", () => {
  const base = "Lun a Vie · 09:00–13:00 y 16:00–20:00";
  const conSabado = agregarHorario(base, "Sábado 09:00–13:00");
  assert.match(conSabado, /Lun a Vie/);
  assert.match(conSabado, /Sábado 09:00–13:00/);
  assert.equal(
    agregarHorario(conSabado, "Sábado 09:00–13:00"),
    conSabado,
  );
});

test("el armador de turnos suma mañana y tarde sin repetir el día", () => {
  assert.equal(
    agregarTurnoHorario("", "Lun a Vie", "09:00", "13:00"),
    "Lun a Vie · 09:00–13:00",
  );
  assert.equal(
    agregarTurnoHorario(
      "Lun a Vie · 09:00–13:00",
      "Lun a Vie",
      "16:00",
      "20:00",
    ),
    "Lun a Vie · 09:00–13:00 y 16:00–20:00",
  );
  assert.equal(
    agregarTurnoHorario("", "Lun a Vie", "15:00", "07:30"),
    "",
  );
});

test("cerrado y 24 hs reemplazan el turno del mismo día", () => {
  assert.equal(
    agregarEstadoHorario("Lun a Vie · 09:00–13:00", "Lun a Vie", "Cerrado"),
    "Lun a Vie · Cerrado",
  );
  assert.equal(
    agregarEstadoHorario("Sábado · 09:00–13:00", "Sábado", "24 hs"),
    "Sábado · 24 hs",
  );
  assert.equal(
    agregarEstadoHorario("Domingo · Cerrado", "Domingo", "Cerrado"),
    "Domingo · Cerrado",
  );
});

test("la ubicación cae a Google Maps con la dirección si no hay link", () => {
  assert.equal(
    urlMapaLanding("Av. Siempreviva 742"),
    "https://www.google.com/maps/search/?api=1&query=Av.%20Siempreviva%20742",
  );
  assert.equal(
    urlMapaLanding("Av. Siempreviva 742", "https://maps.google.com/x"),
    "https://maps.google.com/x",
  );
  assert.equal(urlMapaLanding(""), null);
  assert.match(
    urlMapaEmbedLanding("Av. Siempreviva 742") ?? "",
    /google\.com\/maps\?q=Av\.%20Siempreviva%20742&output=embed/,
  );
});

test("las preguntas frecuentes se recortan, deduplican y limitan", () => {
  const faqs = normalizarPreguntasFrecuentes([
    { pregunta: "¿Hacen envíos?", respuesta: "Sí, a toda la ciudad." },
    { pregunta: "¿Hacen envíos?", respuesta: "Duplicada." },
    { pregunta: "  ", respuesta: "Sin pregunta." },
    ...Array.from({ length: 8 }, (_, i) => ({
      pregunta: `Pregunta ${i}`,
      respuesta: `Respuesta ${i}`,
    })),
  ]);
  assert.equal(faqs.length, 6);
  assert.equal(faqs[0]?.pregunta, "¿Hacen envíos?");
  assert.equal(faqs[1]?.pregunta, "Pregunta 0");
});

test("convierte usuarios de Instagram y Facebook en URLs limpias", () => {
  assert.equal(urlInstagram("@mi.comercio"), "https://www.instagram.com/mi.comercio");
  assert.equal(
    urlInstagram("https://instagram.com/mi.comercio"),
    "https://instagram.com/mi.comercio",
  );
  assert.equal(urlFacebook("mi.comercio"), "https://www.facebook.com/mi.comercio");
  assert.equal(
    urlFacebook("https://facebook.com/mi.comercio"),
    "https://www.facebook.com/mi.comercio",
  );
  assert.equal(
    urlFacebook("https://www.facebook.com/mi.comercio?ref=qr"),
    "https://www.facebook.com/mi.comercio?ref=qr",
  );
  assert.equal(urlFacebook("https://example.com/mi.comercio"), "");
  assert.equal(urlInstagram(""), "");
});

test("normaliza TikTok y descarta hosts ajenos", () => {
  assert.equal(urlTikTok("@mi.comercio"), "https://www.tiktok.com/@mi.comercio");
  assert.equal(
    urlTikTok("https://www.tiktok.com/@mi.comercio"),
    "https://www.tiktok.com/@mi.comercio",
  );
  assert.equal(urlTikTok("https://example.com/@mi.comercio"), "");
  assert.equal(urlTikTok(""), "");
});

test("normaliza destacados: UUIDs únicos y máximo 6", () => {
  const muchos = Array.from({ length: 20 }, (_, i) =>
    `33333333-3333-4333-8333-${String(i).padStart(12, "0")}`,
  );
  const resultado = normalizarDestacados([UUID_A, UUID_A, UUID_B, "no-uuid", ...muchos]);
  assert.equal(resultado.length, 6);
  assert.equal(resultado[0], UUID_A);
  assert.equal(resultado[1], UUID_B);
  assert.deepEqual(normalizarDestacados("nada"), []);
});

test("normaliza el carrusel libre y los tipos de consulta", () => {
  const galeria = normalizarGaleria([
    {
      id: "g1",
      titulo: "Nuestro equipo",
      descripcion: "Somos tres personas.",
      imagenUrl: "https://cdn.test/equipo.jpg",
    },
    { titulo: "Sin imagen", imagenUrl: "javascript:alert(1)" },
    {
      id: "g2",
      titulo: "Trabajo",
      imagenUrl: "https://cdn.test/trabajo.jpg",
    },
  ]);
  assert.equal(galeria.length, 2);
  assert.equal(galeria[0]?.titulo, "Nuestro equipo");
  assert.equal(galeria[1]?.id, "g2");

  const tipos = normalizarTiposConsulta([
    "Presupuesto",
    " presupuesto ",
    "",
    "Servicio",
  ]);
  assert.deepEqual(tipos, ["Presupuesto", "Servicio"]);
});

test("arma el mensaje y el link wa.me de la consulta", () => {
  const datos = {
    nombre: "Ana",
    telefono: "351 555-4444",
    zona: "Centro",
    tipo: "Presupuesto",
    detalle: "Necesito un sillón",
  };
  const mensaje = mensajeConsultaLanding("Boutique Sol", datos);
  assert.match(mensaje, /Boutique Sol/);
  assert.match(mensaje, /Ana/);
  assert.match(mensaje, /351 555-4444/);
  assert.match(mensaje, /Centro/);
  assert.match(mensaje, /Presupuesto/);

  const link = linkConsultaWhatsApp("351 555-4444", "Boutique Sol", datos);
  assert.ok(link);
  assert.match(link!, /^https:\/\/wa\.me\/\d+\?text=/);
  const texto = decodeURIComponent(link!.split("?text=")[1]);
  assert.match(texto, /Boutique Sol/);
  assert.equal(linkConsultaWhatsApp(null, "Boutique", datos), null);
});

test("normaliza reseñas y comentarios sin permitir bloques vacíos", () => {
  const config = normalizarLandingConfig({
    mostrarResenas: true,
    googleResenasUrl: "https://g.page/r/abc/review",
    comentarios: [
      { nombre: "Ana", texto: "Excelente atención", estrellas: 5 },
      { nombre: "", texto: "  Muy lindo local  ", estrellas: 9 },
      { nombre: "Sin texto", texto: "", estrellas: 4 },
      { nombre: "Extra", texto: "Tercer comentario válido", estrellas: 3 },
      { nombre: "Cuarto", texto: "No debería entrar", estrellas: 5 },
    ],
  });

  assert.equal(config.mostrarResenas, true);
  assert.equal(config.googleResenasUrl, "https://g.page/r/abc/review");
  assert.equal(config.comentarios.length, 3);
  assert.deepEqual(config.comentarios[0], {
    nombre: "Ana",
    texto: "Excelente atención",
    estrellas: 5,
  });
  assert.equal(config.comentarios[1]?.nombre, "Clienta");
  assert.equal(config.comentarios[1]?.estrellas, 5);
  assert.equal(config.comentarios[2]?.nombre, "Extra");
});

test("normalizarLandingConfig sanea texto, URLs y destacados", () => {
  const config = normalizarLandingConfig({
    descripcion: "  Hola <b>mundo</b>  ",
    horarios: "Lun a Vie",
    portadaUrl: "javascript:alert(1)",
    mapaUrl: "https://maps.test/x",
    whatsapp: "351 555-4444",
    instagram: "@gadu",
    tiktok: "@gadu",
    destacados: [UUID_A, "x"],
  });

  assert.equal(config.descripcion, "Hola b mundo /b");
  assert.equal(config.horarios, "Lun a Vie");
  assert.equal(config.portadaUrl, "");
  assert.equal(config.mapaUrl, "https://maps.test/x");
  assert.equal(config.tiktok, "@gadu");
  assert.deepEqual(config.destacados, [UUID_A]);
  assert.equal(config.logoUrl, "");
});

test("descripción por defecto y landing completa", () => {
  assert.match(descripcionLanding("Boutique Sol", ""), /Boutique Sol/);
  assert.equal(descripcionLanding("Boutique Sol", "Ropa de autor"), "Ropa de autor");
  assert.equal(
    landingCompleta({ ...LANDING_VACIA, descripcion: "Ropa", whatsapp: "351" }),
    true,
  );
  assert.equal(
    landingCompleta({ ...LANDING_VACIA, descripcion: "", whatsapp: "351" }),
    false,
  );
});

test("los mensajes de la landing no incluyen link ni combos", () => {
  const general = mensajeLanding("Boutique Sol");
  assert.match(general, /página web de Boutique Sol/);
  assert.doesNotMatch(general, /https?:\/\//);
  assert.doesNotMatch(general, /combo|descuento/i);

  const producto = mensajeProductoLanding("Vestido lino");
  assert.match(producto, /Vestido lino/);
  assert.doesNotMatch(producto, /https?:\/\//);
  assert.doesNotMatch(producto, /combo|descuento/i);
});

test("los links de WhatsApp usan el teléfono y el mensaje limpio", () => {
  const general = linkWhatsappLanding("11 5555-0101", "Boutique Sol");
  assert.ok(general);
  assert.match(general!, /^https:\/\/wa\.me\/5491155550101\?text=/);
  const texto = decodeURIComponent(general!.split("?text=")[1]);
  assert.match(texto, /Boutique Sol/);
  assert.doesNotMatch(texto, /https?:\/\//);

  const producto = linkWhatsappProductoLanding("11 5555-0101", "Vestido");
  assert.ok(producto);
  const textoProducto = decodeURIComponent(producto!.split("?text=")[1]);
  assert.doesNotMatch(textoProducto, /https?:\/\//);
  assert.equal(linkWhatsappLanding(null, "Boutique"), null);
});

test("cada plan limita sus temas y diseños de landing", () => {
  assert.deepEqual(temasPermitidos(null), ["libreta"]);
  assert.deepEqual(disenosPermitidos(null), ["clasico"]);

  const pro = temasPermitidos({
    temasLanding: ["libreta", "noir", "rose"],
  });
  assert.equal(pro.length, 3);
  assert.deepEqual(
    disenosPermitidos({ disenosLanding: ["clasico", "editorial"] }),
    ["clasico", "editorial"],
  );

  const premium = temasPermitidos({
    temasLanding: [
      "libreta",
      "noir",
      "tinta",
      "rose",
      "bosque",
      "pizarra",
      "cobalto",
      "lavanda",
      "violeta",
      "durazno",
      "fucsia",
      "turquesa",
    ],
  });
  assert.equal(premium.length, 12);
  assert.equal(
    disenosPermitidos({
      disenosLanding: ["clasico", "editorial", "vidriera", "tienda"],
    }).length,
    4,
  );
});

test("normaliza tema y diseño y genera variables RGB para la landing", () => {
  assert.equal(normalizarTemaLanding("noir"), "noir");
  assert.equal(normalizarTemaLanding("inventado"), "libreta");
  assert.equal(normalizarDisenoLanding("profesionales"), "profesionales");
  assert.equal(normalizarDisenoLanding("turnos"), "turnos");
  assert.equal(normalizarDisenoLanding("inmobiliaria"), "inmobiliaria");
  // `minimal` ya no existe: cae al diseño base.
  assert.equal(normalizarDisenoLanding("minimal"), "clasico");
  assert.equal(normalizarDisenoLanding("inventado"), "clasico");

  const vars = cssVarsTemaLanding("noir");
  assert.match(vars["--paper"], /^\d+ \d+ \d+$/);
  assert.match(vars["--accent"], /^\d+ \d+ \d+$/);
  assert.equal(Object.keys(vars).length > 5, true);

  const noche = cssVarsTemaLanding("noir", "noche");
  assert.notEqual(noche["--paper"], vars["--paper"]);
});

test("la muestra de tema cambia con el modo y trae los cuatro colores", () => {
  const dia = muestraTemaLanding("noir", "dia");
  const noche = muestraTemaLanding("noir", "noche");

  for (const valor of [dia.paper, dia.surface, dia.accent, dia.ink]) {
    assert.match(valor, /^\d+ \d+ \d+$/);
  }
  assert.notEqual(dia.paper, noche.paper);
  assert.equal(muestraTemaLanding("inventado").paper.length > 0, true);
});

/* -------------------------------------------------------------------------- */
/* Fase 109: link de reservas de GADU Turnos                                  */
/* -------------------------------------------------------------------------- */

test("el link de reservas sólo acepta https público", () => {
  assert.equal(
    urlReservasLanding("https://gaduturnos.vercel.app/boutique-sur"),
    "https://gaduturnos.vercel.app/boutique-sur",
  );
  assert.equal(
    urlReservasLanding("  https://gaduturnos.vercel.app/x?d=1  "),
    "https://gaduturnos.vercel.app/x?d=1",
  );
  // Cualquier host público vale (dominios propios incluidos).
  assert.equal(
    urlReservasLanding("https://turnos.micomercito.com.ar/agenda"),
    "https://turnos.micomercito.com.ar/agenda",
  );

  // http y esquemas peligrosos quedan afuera.
  assert.equal(urlReservasLanding("http://gaduturnos.vercel.app/x"), "");
  assert.equal(urlReservasLanding("javascript:alert(1)"), "");
  assert.equal(urlReservasLanding("data:text/html,<b>x</b>"), "");
  assert.equal(urlReservasLanding("gaduturnos.vercel.app"), "");

  // Credenciales embebidas, espacios y hosts privados tampoco.
  assert.equal(
    urlReservasLanding("https://user:pass@gaduturnos.vercel.app/x"),
    "",
  );
  assert.equal(urlReservasLanding("https://x.test/a b"), "");
  assert.equal(urlReservasLanding('https://x.test/a"b'), "");
  assert.equal(urlReservasLanding("https://localhost:3000/x"), "");
  assert.equal(urlReservasLanding("https://127.0.0.1/x"), "");
  assert.equal(urlReservasLanding("https://10.0.0.5/x"), "");
  assert.equal(urlReservasLanding("https://192.168.0.10/x"), "");
  assert.equal(urlReservasLanding("https://[::1]/x"), "");
  assert.equal(urlReservasLanding("https://boutique.local/x"), "");

  // Vacío y demasiado largo no se guardan (mejor vacío que un link roto).
  assert.equal(urlReservasLanding(""), "");
  assert.equal(urlReservasLanding(null), "");
  assert.equal(
    urlReservasLanding(`https://x.test/${"a".repeat(600)}`),
    "",
  );
});

test("detecta si el link de reservas pertenece a un host conocido de Turnos", () => {
  assert.equal(
    esHostTurnosConocido("https://gaduturnos.vercel.app/reservar.html?slug=x"),
    true,
  );
  assert.equal(
    esHostTurnosConocido("https://turnos.micomercito.com.ar/agenda"),
    false,
  );
  assert.equal(esHostTurnosConocido("http://gaduturnos.vercel.app/x"), false);
  assert.equal(esHostTurnosConocido(""), false);
});

test("la configuración normalizada incluye y sanea urlTurnos", () => {
  assert.equal(LANDING_VACIA.urlTurnos, "");

  const valido = normalizarLandingConfig({
    urlTurnos: "https://gaduturnos.vercel.app/mi-negocio",
  });
  assert.equal(valido.urlTurnos, "https://gaduturnos.vercel.app/mi-negocio");

  const invalido = normalizarLandingConfig({
    urlTurnos: "http://gaduturnos.vercel.app/mi-negocio",
  });
  assert.equal(invalido.urlTurnos, "");

  const vacio = normalizarLandingConfig({});
  assert.equal(vacio.urlTurnos, "");
});
