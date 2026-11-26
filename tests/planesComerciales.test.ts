import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  ARS_POR_USD_REFERENCIA,
  DIAS_PRUEBA,
  PLANES_COMERCIALES,
  PRECIO_MINIMO_USD,
  calcularPeriodos,
  combinarPlanes,
  descuentoPeriodo,
  etiquetaDuracion,
  etiquetaLimites,
  pisoArs,
  planCumplePiso,
  precioPeriodo,
} from "../src/lib/planesComerciales.ts";

/**
 * Contrato del tarifario público (landing `/inicio`) contra el SQL de planes.
 *
 * No toca ninguna base: protege que la landing no vuelva a publicar precios
 * hardcodeados ni límites que no coincidan con lo que la app aplica de verdad.
 */

const raiz = new URL("../", import.meta.url);

function leer(ruta: string): string {
  return readFileSync(new URL(ruta, raiz), "utf8");
}

/** Filas del seed de planes: nombre, precio, empleados, revendedores, días. */
function seedPlanes(): Array<{
  nombre: string;
  precio: number;
  empleados: number;
  revendedores: number;
  dias: number;
}> {
  const sql = leer("supabase/sql/fase4-suscripciones.sql");
  const bloque = /values\s*([\s\S]*?)\s*on conflict/i.exec(sql);
  assert.ok(bloque, "no encontramos el bloque values del seed de planes");

  const filas: Array<{
    nombre: string;
    precio: number;
    empleados: number;
    revendedores: number;
    dias: number;
  }> = [];

  const patron =
    /\(\s*'([^']+)'\s*,\s*([\d.]+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g;
  let coincidencia: RegExpExecArray | null;
  while ((coincidencia = patron.exec(bloque[1])) !== null) {
    filas.push({
      nombre: coincidencia[1],
      precio: Number(coincidencia[2]),
      empleados: Number(coincidencia[3]),
      revendedores: Number(coincidencia[4]),
      dias: Number(coincidencia[5]),
    });
  }

  return filas;
}

test("hay tres planes con nombres únicos y precio ascendente", () => {
  assert.equal(PLANES_COMERCIALES.length, 3);

  const nombres = new Set(PLANES_COMERCIALES.map((plan) => plan.nombre));
  assert.equal(nombres.size, PLANES_COMERCIALES.length);

  const precios = PLANES_COMERCIALES.map((plan) => plan.precioArs);
  const ordenados = [...precios].sort((a, b) => a - b);
  assert.deepEqual(precios, ordenados);
});

test("todos los planes superan el piso de USD 25 por negocio", () => {
  assert.equal(PRECIO_MINIMO_USD, 25);
  assert.equal(pisoArs(), 25_000);

  for (const plan of PLANES_COMERCIALES) {
    assert.ok(
      plan.precioUsdRef >= PRECIO_MINIMO_USD,
      `${plan.nombre}: USD ${plan.precioUsdRef} no supera el piso`,
    );
    assert.ok(
      plan.precioArs >= pisoArs(),
      `${plan.nombre}: $ ${plan.precioArs} no supera el piso en ARS`,
    );
    assert.ok(
      planCumplePiso(plan),
      `${plan.nombre}: precio ARS incoherente con la referencia USD`,
    );
  }
});

test("el piso acepta el ARS calculado con el blue real", () => {
  // Fase 89: la base es USD y el ARS se guarda al blue, así que el importe
  // deja de ser un múltiplo fijo de $1.000.
  const alBlue = { ...PLANES_COMERCIALES[0], precioArs: 75_000 }; // USD 50 × 1.500
  assert.ok(planCumplePiso(alBlue), "un plan al blue tiene que pasar el piso");

  // Cualquier valor por encima del nominal también es válido.
  const masCaro = { ...PLANES_COMERCIALES[0], precioArs: 90_000 };
  assert.ok(planCumplePiso(masCaro));

  // Por debajo del piso comercial (USD 25 → $25.000) se rechaza.
  const bajo = { ...PLANES_COMERCIALES[0], precioArs: 20_000 };
  assert.equal(planCumplePiso(bajo), false);

  // Importes basura o USD por debajo del mínimo, también.
  assert.equal(planCumplePiso({ ...PLANES_COMERCIALES[0], precioArs: 0 }), false);
  assert.equal(
    planCumplePiso({ ...PLANES_COMERCIALES[0], precioUsdRef: 10, precioArs: 50_000 }),
    false,
  );
});

test("el tarifario vigente es $ 50.000 / $ 100.000 / $ 150.000", () => {
  assert.deepEqual(
    PLANES_COMERCIALES.map((plan) => plan.precioArs),
    [50_000, 100_000, 150_000],
  );
  assert.deepEqual(
    PLANES_COMERCIALES.map((plan) => plan.precioUsdRef),
    [50, 100, 150],
  );
});

test("la prueba comunicada es de 15 días", () => {
  assert.equal(DIAS_PRUEBA, 15);
});

test("los precios por plazo son proporcionales y con descuento", () => {
  assert.deepEqual(
    calcularPeriodos(50_000).map((periodo) => periodo.precioArs),
    [50_000, 142_500, 273_000, 510_000],
  );
  assert.deepEqual(
    PLANES_COMERCIALES[1].periodos.map((periodo) => periodo.precioArs),
    [100_000, 285_000, 546_000, 1_020_000],
  );
  assert.deepEqual(
    PLANES_COMERCIALES[2].periodos.map((periodo) => periodo.precioArs),
    [150_000, 427_500, 819_000, 1_530_000],
  );

  assert.equal(etiquetaDuracion(30), "1 mes (30 días)");
  assert.equal(etiquetaDuracion(90), "3 meses (90 días)");
  assert.equal(etiquetaDuracion(365), "12 meses (365 días)");
  // Fase 89: 4 meses (120 días) ya no se publica.
  assert.equal(etiquetaDuracion(120), "4 meses (120 días)");
  assert.equal(
    PLANES_COMERCIALES[0].periodos.some((periodo) => periodo.dias === 120),
    false,
  );
});

test("precioPeriodo usa el plazo pedido o cae al proporcional", () => {
  const plan = PLANES_COMERCIALES[0];
  assert.equal(precioPeriodo(plan, 90), 142_500);

  const sinPeriodos = { ...plan, periodos: [] };
  assert.equal(precioPeriodo(sinPeriodos, 180), 273_000);
});

test("combinarPlanes respeta los precios por plazo de la base", () => {
  const planes = combinarPlanes([
    {
      nombre: "Emprendedor",
      precioArs: 50_000,
      limiteEmpleados: 1,
      limiteRevendedores: 2,
      diasDuracion: 30,
      preciosPeriodos: {
        "30": 52_000,
        "90": 150_000,
        "180": 300_000,
        "365": 520_000,
      },
    },
  ]);

  assert.equal(planes.length, 1);
  assert.equal(planes[0].precioArs, 52_000);
  assert.equal(planes[0].precioUsdRef, 52);
  assert.deepEqual(
    planes[0].periodos.map((periodo) => periodo.precioArs),
    [52_000, 150_000, 300_000, 520_000],
  );
});

test("el precio en ARS es coherente con el ancla en USD", () => {
  for (const plan of PLANES_COMERCIALES) {
    assert.equal(
      plan.precioArs,
      plan.precioUsdRef * ARS_POR_USD_REFERENCIA,
      `${plan.nombre}: $ ${plan.precioArs} ≠ USD ${plan.precioUsdRef} × ${ARS_POR_USD_REFERENCIA}`,
    );
  }
});

test("nombres y límites coinciden con el seed de la base", () => {
  const seed = seedPlanes();
  assert.equal(seed.length, 3, "el seed de fase4 debería tener 3 planes");

  for (const plan of PLANES_COMERCIALES) {
    const fila = seed.find((item) => item.nombre === plan.nombre);
    assert.ok(fila, `el plan "${plan.nombre}" no existe en el seed de la base`);
    assert.equal(
      plan.limiteEmpleados,
      fila!.empleados,
      `${plan.nombre}: empleadas de la landing ≠ base`,
    );
    assert.equal(
      plan.limiteRevendedores,
      fila!.revendedores,
      `${plan.nombre}: revendedoras de la landing ≠ base`,
    );
  }
});

test("la etiqueta de límites usa singular y plural correctos", () => {
  const emprendedor = PLANES_COMERCIALES[0];
  assert.equal(etiquetaLimites(emprendedor), "1 empleada · 2 revendedoras");

  const mayorista = PLANES_COMERCIALES[2];
  assert.equal(etiquetaLimites(mayorista), "10 empleadas · 25 revendedoras");
});

test("sin datos de la nube, la landing usa el tarifario de respaldo", () => {
  assert.deepEqual(combinarPlanes(null), PLANES_COMERCIALES.map((p) => ({ ...p })));
  assert.deepEqual(combinarPlanes([]), PLANES_COMERCIALES.map((p) => ({ ...p })));
});

test("toma precio, límites y días vigentes de public.planes", () => {
  const planes = combinarPlanes([
    {
      nombre: "Emprendedor",
      precioArs: 60_000,
      limiteEmpleados: 4,
      limiteRevendedores: 9,
      diasDuracion: 30,
    },
    {
      nombre: "Equipo",
      precioArs: 120_000,
      limiteEmpleados: 3,
      limiteRevendedores: 8,
      diasDuracion: 28,
    },
  ]);

  assert.equal(planes.length, 2);
  assert.equal(planes[0].nombre, "Emprendedor");
  assert.equal(planes[0].precioArs, 60_000);
  assert.equal(planes[0].precioUsdRef, 60);
  assert.equal(planes[0].limiteEmpleados, 4);
  assert.equal(planes[0].limiteRevendedores, 9);
  assert.equal(planes[0].diasDuracion, 30);

  assert.equal(planes[1].precioArs, 120_000);
  assert.equal(planes[1].precioUsdRef, 120);
  assert.equal(planes[1].diasDuracion, 28);
});

test("oculta los planes que la base no devuelve (inactivos o dados de baja)", () => {
  const planes = combinarPlanes([
    {
      nombre: "Emprendedor",
      precioArs: 50_000,
      limiteEmpleados: 1,
      limiteRevendedores: 2,
      diasDuracion: 30,
    },
    {
      nombre: "Mayorista",
      precioArs: 150_000,
      limiteEmpleados: 10,
      limiteRevendedores: 25,
      diasDuracion: 30,
    },
  ]);

  assert.equal(planes.length, 2);
  assert.deepEqual(
    planes.map((plan) => plan.nombre),
    ["Emprendedor", "Mayorista"],
  );
});

test("si renombran un plan, lo cruza por límites de equipo", () => {
  const planes = combinarPlanes([
    {
      nombre: "Equipo Pro",
      precioArs: 110_000,
      limiteEmpleados: 3,
      limiteRevendedores: 8,
      diasDuracion: 30,
    },
  ]);

  assert.equal(planes.length, 1);
  assert.equal(planes[0].nombre, "Equipo Pro");
  assert.equal(planes[0].precioArs, 110_000);
  assert.equal(planes[0].precioUsdRef, 110);
});

test("ignora filas inválidas o con precios en cero", () => {  const planes = combinarPlanes([
    {
      nombre: "Emprendedor",
      precioArs: 0,
      limiteEmpleados: 1,
      limiteRevendedores: 2,
      diasDuracion: 30,
    },
    {
      nombre: "",
      precioArs: 80_000,
      limiteEmpleados: 1,
      limiteRevendedores: 2,
      diasDuracion: 30,
    },
    {
      nombre: "Plan inventado",
      precioArs: 999_000,
      limiteEmpleados: 99,
      limiteRevendedores: 99,
      diasDuracion: 30,
    },
  ]);

  assert.deepEqual(planes, PLANES_COMERCIALES.map((p) => ({ ...p })));
});

test("los plazos publicados son 30/90/180/365 (sin 120)", () => {
  assert.deepEqual(
    PLANES_COMERCIALES[0].periodos.map((periodo) => periodo.dias),
    [30, 90, 180, 365],
  );
  assert.equal(descuentoPeriodo(PLANES_COMERCIALES[0], 180), 0.09);
  assert.equal(descuentoPeriodo(PLANES_COMERCIALES[0], 365), 0.15);
  assert.equal(descuentoPeriodo(PLANES_COMERCIALES[0], 120), 0.08);
});

test("si los precios de la base no son ascendentes, usa los precios de la nube (no el respaldo)", () => {
  const planes = combinarPlanes([
    {
      nombre: "Emprendedor",
      precioArs: 30_000,
      limiteEmpleados: 1,
      limiteRevendedores: 2,
      diasDuracion: 30,
    },
    {
      nombre: "Equipo",
      precioArs: 600_000,
      limiteEmpleados: 3,
      limiteRevendedores: 8,
      diasDuracion: 30,
    },
    {
      nombre: "Mayorista",
      precioArs: 100_000,
      limiteEmpleados: 10,
      limiteRevendedores: 25,
      diasDuracion: 30,
    },
  ]);

  // Con el nuevo comportamiento, usa los precios de la nube aunque no sean ascendentes
  assert.equal(planes.length, 3);
  assert.equal(planes[0].precioArs, 30_000);
  assert.equal(planes[1].precioArs, 600_000);
  assert.equal(planes[2].precioArs, 100_000);
});

test("la landing no vuelve a hardcodear los precios viejos", () => {
  const pagina = leer("src/app/inicio/page.tsx");

  assert.match(
    pagina,
    /combinarPlanes/,
    "la landing debería cruzar los planes de la base con el tarifario",
  );
  assert.match(
    pagina,
    /cargarPlanesLanding/,
    "la landing debería leer los planes públicos con el cache server-side",
  );
  assert.match(
    pagina,
    /cargarVideosLanding/,
    "la landing debería leer los videos públicos con el cache server-side",
  );
  assert.match(
    pagina,
    /export const dynamic = "force-dynamic"/,
    "la landing no puede quedar cacheada estáticamente",
  );
  assert.doesNotMatch(
    pagina,
    /\$\s*7\.000|\$\s*15\.000|\$\s*30\.000/,
    "quedaron precios viejos hardcodeados en la landing",
  );
});

test("la migración de precios sube los tres planes y es idempotente", () => {
  const sql = leer("supabase/sql/fase73-precios-planes.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  for (const plan of PLANES_COMERCIALES) {
    assert.ok(
      plano.includes(`'${plan.nombre.toLowerCase()}'`),
      `la migración no menciona el plan ${plan.nombre}`,
    );
    assert.ok(
      plano.includes(`precio_usd = ${plan.precioArs}`),
      `la migración no fija $ ${plan.precioArs} para ${plan.nombre}`,
    );
  }

  // Solo sube: nunca baja un precio ya cargado a mano desde el panel.
  assert.match(plano, /precio_usd < \d+/);
  assert.doesNotMatch(plano, /delete from|truncate|drop table/);
});

test("la migración formal es idéntica al SQL del editor", () => {
  const editor = leer("supabase/sql/fase73-precios-planes.sql");
  const migracion = leer(
    "supabase/migrations/20270118000000_precios_planes.sql",
  );
  assert.equal(migracion.trim(), editor.trim());
});

test("la RPC pública de planes devuelve solo datos comerciales", () => {
  const sql = leer("supabase/sql/fase76-planes-publicos.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /create or replace function public\.planes_publicos\(\)/);
  assert.match(plano, /security definer/);
  assert.match(plano, /grant execute on function public\.planes_publicos\(\) to anon, authenticated/);
  assert.doesNotMatch(plano, /select \*/);
  assert.doesNotMatch(plano, /p\.id|created_at|user_id/);
  assert.match(plano, /where coalesce\(p\.activo, true\) = true/);
});

test("la migración 76 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270121000000_planes_publicos.sql").trim(),
    leer("supabase/sql/fase76-planes-publicos.sql").trim(),
  );
});

test("el contenido de la landing solo se lee por RPC y exige superadmin", () => {
  const sql = leer("supabase/sql/fase77-contenido-landing.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /create table if not exists public\.contenido_landing/);
  assert.match(plano, /revoke all on table public\.contenido_landing from anon, authenticated/);
  assert.match(plano, /contenido_landing_publico\(\)/);
  assert.match(plano, /grant execute on function public\.contenido_landing_publico\(\) to anon, authenticated/);
  assert.match(plano, /contenido_landing_admin\(\)/);
  assert.match(plano, /guardar_contenido_landing/);
  assert.match(plano, /if not public\.es_superadmin\(\)/);
  assert.match(plano, /youtube_video_id ~ '\^\[a-za-z0-9_-\]\{11\}\$'/);
  assert.doesNotMatch(plano, /grant select on table public\.contenido_landing/);
});

test("la migración 77 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270122000000_contenido_landing.sql").trim(),
    leer("supabase/sql/fase77-contenido-landing.sql").trim(),
  );
});

test("la migración 80 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270128000000_videos_landing.sql").trim(),
    leer("supabase/sql/fase80-videos-landing.sql").trim(),
  );
});

test("la Fase 80 agrega la lista de videos y exige superadmin para escribir", () => {
  const sql = leer("supabase/sql/fase80-videos-landing.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /add column if not exists videos jsonb not null default '\[\]'::jsonb/);
  // Compatibilidad: el video legacy se copia como primero de la lista.
  assert.match(plano, /update public\.contenido_landing/);
  assert.match(plano, /jsonb_build_array\(/);
  assert.match(plano, /youtube_video_id is not null/);
  // Lectura pública de la lista (la tabla sigue sin acceso directo).
  assert.match(plano, /contenido_landing_videos_publico\(\)/);
  assert.match(
    plano,
    /grant execute on function public\.contenido_landing_videos_publico\(\) to anon, authenticated/,
  );
  // Escritura: sólo superadmin y tope de 3.
  assert.match(plano, /guardar_videos_landing\(p_videos jsonb\)/);
  assert.match(plano, /if not public\.es_superadmin\(\)/);
  assert.match(plano, /jsonb_array_length\(v_bruto\) > 3/);
  assert.match(plano, /demasiados_videos/);
  assert.doesNotMatch(plano, /grant select on table public\.contenido_landing/);
});

test("la Fase 78 agrega precios por plazo y RPCs de superadmin", () => {
  const sql = leer("supabase/sql/fase78-planes-periodos.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /add column if not exists precios_periodos jsonb/);
  assert.match(plano, /precios_periodos = jsonb_build_object/);
  assert.match(plano, /'180', round\(p\.precio_usd \* 6 \* 0\.91\)/);
  assert.match(plano, /not in \('30', '90', '180', '365'\)/);
  assert.match(plano, /p_precios ->> '180'/);
  assert.match(plano, /drop function if exists public\.planes_publicos\(\)/);
  assert.match(plano, /precios_periodos jsonb/);
  assert.match(plano, /planes_periodos_admin\(\)/);
  assert.match(plano, /guardar_plan_periodos\(/);
  assert.match(plano, /if not public\.es_superadmin\(\)/);
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("la migración 78 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270123000000_planes_periodos.sql").trim(),
    leer("supabase/sql/fase78-planes-periodos.sql").trim(),
  );
});

test("la Fase 79 guarda el detalle del rubro sin cambiar el contrato viejo", () => {
  const sql = leer("supabase/sql/fase79-rubro-detalle.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /add column if not exists rubro_detalle text/);
  assert.match(plano, /registrar_solicitud_acceso_detalle\(/);
  assert.match(plano, /grant execute on function public\.registrar_solicitud_acceso_detalle/);
  assert.match(plano, /to anon, authenticated/);
  assert.match(plano, /motivo', 'rubro_detalle'/);
});

test("la migración 79 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270124000000_rubro_detalle.sql").trim(),
    leer("supabase/sql/fase79-rubro-detalle.sql").trim(),
  );
});

test("la Fase 80 permite códigos prepago con plan", () => {
  const sql = leer("supabase/sql/fase80-cupones-con-plan.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /add column if not exists plan_id uuid/);
  assert.match(plano, /admin_generar_cupon_plan\(/);
  assert.match(plano, /insert into public\.cupones_prepago/);
  assert.match(plano, /plan_id = case/);
  assert.match(plano, /coalesce\(v_cupon\.plan_id, s\.plan_id\)/);
  assert.match(plano, /when coalesce\(s\.es_lifetime, false\) then s\.plan_id/);
  assert.match(plano, /grant execute on function public\.admin_generar_cupon_plan/);
});

test("la migración 80 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270125000000_cupones_con_plan.sql").trim(),
    leer("supabase/sql/fase80-cupones-con-plan.sql").trim(),
  );
});

test("la Fase 81 agrega la matriz de descuentos y la RPC v2", () => {
  const sql = leer("supabase/sql/fase81-descuentos-periodos.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /add column if not exists descuentos_periodos jsonb/);
  assert.match(plano, /'120', round\(p\.precio_usd \* 4 \* 0\.92\)/);
  assert.match(plano, /descuentos_periodos = jsonb_build_object/);
  assert.match(plano, /planes_periodos_admin_v2\(\)/);
  assert.match(plano, /guardar_plan_periodos_v2\(/);
  assert.match(plano, /p_descuentos ->> v_clave/);
  assert.match(plano, /descuentos_periodos jsonb/);
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("la migración 81 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270126000000_descuentos_periodos.sql").trim(),
    leer("supabase/sql/fase81-descuentos-periodos.sql").trim(),
  );
});

test("la migración 83 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270129000000_trafico_catalogo.sql").trim(),
    leer("supabase/sql/fase83-trafico-catalogo.sql").trim(),
  );
});

test("la Fase 83 agrega contadores diarios y tráfico sin datos personales", () => {
  const sql = leer("supabase/sql/fase83-trafico-catalogo.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  // Contadores por día (nunca una fila por evento).
  assert.match(plano, /create table if not exists public\.catalogo_trafico_diario/);
  assert.match(plano, /create table if not exists public\.producto_vistas_diarias/);
  assert.match(plano, /primary key \(negocio_id, dia\)/);
  assert.match(plano, /primary key \(producto_id, dia\)/);

  // Registro público con eventos whitelisteados y producto validado.
  assert.match(plano, /registrar_evento_catalogo\(/);
  assert.match(
    plano,
    /v_evento not in \('visita', 'vista', 'click_whatsapp', 'click_compartir'\)/,
  );
  assert.match(plano, /grant execute on function public\.registrar_evento_catalogo\(text, text, uuid\) to anon, authenticated/);

  // Lecturas: dueña y superadmin, con topes.
  assert.match(plano, /trafico_catalogo_admin\(/);
  assert.match(plano, /admin_trafico_saas\(/);
  assert.match(plano, /if not public\.es_superadmin\(\)/);
  assert.match(plano, /limit 5/);
  assert.match(plano, /limit 10/);

  // Retención y privacidad: sin columnas de IP, user-agent ni cookies.
  assert.match(plano, /limpiar_trafico_antiguo\(/);
  assert.doesNotMatch(
    plano,
    /(^|\s)(ip|user_agent|cookie|fingerprint)\s+(text|inet|uuid|jsonb)/,
  );
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("la migración 84 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270130000000_solicitudes_estado.sql").trim(),
    leer("supabase/sql/fase84-solicitudes-estado.sql").trim(),
  );
});

test("la Fase 84 cambia estado y notas sólo con superadmin", () => {
  const sql = leer("supabase/sql/fase84-solicitudes-estado.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /actualizar_solicitud_acceso\(/);
  // Guarda de rol: misma que la RPC de lectura de la Fase 75.
  assert.match(plano, /if not public\.es_superadmin\(\)/);
  assert.match(plano, /errcode = '42501'/);

  // Validación de estados (los cuatro del check de la tabla).
  assert.match(
    plano,
    /v_estado not in \('nuevo', 'contactado', 'convertido', 'descartado'\)/,
  );
  // Tope de notas y conservación explícita de `null`.
  assert.match(plano, /char_length\(coalesce\(v_notas, ''\)\) > 500/);
  assert.match(plano, /case when p_notas is null then s\.notas else v_notas end/);
  assert.match(plano, /actualizado_en = timezone\('utc'::text, now\(\)\)/);

  // Permisos: sólo authenticated puede ejecutarla; la tabla sigue cerrada.
  assert.match(
    plano,
    /grant execute on function public\.actualizar_solicitud_acceso\(uuid, text, text\) to authenticated/,
  );
  assert.match(
    plano,
    /revoke all on function public\.actualizar_solicitud_acceso\(uuid, text, text\) from public/,
  );
  assert.doesNotMatch(plano, /grant (update|insert|delete|all) on table public\.solicitudes_acceso/);
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("la migración 85 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270131000000_moneda_negocio.sql").trim(),
    leer("supabase/sql/fase85-moneda-negocio.sql").trim(),
  );
});

test("la migración 87 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270132000000_moneda_onboarding.sql").trim(),
    leer("supabase/sql/fase87-moneda-onboarding.sql").trim(),
  );
});

test("la Fase 87 agrega la confirmación de moneda sin tocar datos", () => {
  const sql = leer("supabase/sql/fase87-moneda-onboarding.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(
    plano,
    /add column if not exists moneda_confirmada_en timestamptz/,
  );
  assert.match(plano, /comment on column public\.negocios\.moneda_confirmada_en/);
  // Backfill de los negocios existentes, sin borrar ni reescribir la moneda.
  assert.match(
    plano,
    /update public\.negocios set moneda_confirmada_en = coalesce\(moneda_confirmada_en, timezone\('utc', now\(\)\)\)/,
  );
  assert.doesNotMatch(plano, /delete from|truncate|drop column/i);
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("la migración 88 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270133000000_notificaciones_auditoria.sql").trim(),
    leer("supabase/sql/fase88-notificaciones-auditoria.sql").trim(),
  );
});

test("la Fase 88 audita equipo, negocios y leads sin tocar datos", () => {
  const sql = leer("supabase/sql/fase88-notificaciones-auditoria.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  // Triggers nuevos sobre las tablas correctas.
  assert.match(plano, /create trigger trg_audit_negocios/);
  assert.match(plano, /create trigger trg_audit_miembros_negocio/);
  assert.match(plano, /create trigger trg_audit_solicitudes_acceso/);
  assert.match(plano, /after insert on auth\.users/);
  assert.match(plano, /exception when others then/);

  // RPCs de novedades y auditoría, con guard de superadmin.
  assert.match(plano, /create or replace function public\.admin_novedades/);
  assert.match(plano, /create or replace function public\.admin_auditoria/);
  assert.match(plano, /create or replace function public\.purgar_auditoria/);
  assert.match(plano, /if not public\.es_superadmin\(\) then/);

  // Resumen v2 sin la tabla legacy y purga manual.
  assert.match(plano, /from auth\.users u/);
  assert.doesNotMatch(plano, /from public\.usuarios u/);
  assert.match(plano, /make_interval\(days => v_dias\)/);
  assert.doesNotMatch(plano, /grant (update|delete) on table public\.audit_log/i);
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("la Fase 85 agrega la moneda del negocio y la expone en el catálogo", () => {
  const sql = leer("supabase/sql/fase85-moneda-negocio.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /add column if not exists moneda text not null default 'ars'/);
  assert.match(
    plano,
    /check \(moneda in \('ars', 'usd', 'mxn', 'clp', 'cop', 'uyu', 'pen', 'brl'\)\)/,
  );
  // El JSON público del negocio gana `moneda` para que el catálogo formatee.
  assert.match(plano, /catalogo_negocio_json\(/);
  assert.match(plano, /'moneda',\s+coalesce\(v_negocio\.moneda, 'ars'\)/);
  assert.match(
    plano,
    /grant execute on function public\.catalogo_negocio_json\(uuid\) to anon, authenticated/,
  );
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("combinarPlanes usa los plazos activos de la base", () => {
  const planes = combinarPlanes([
    {
      nombre: "Emprendedor",
      precioArs: 50_000,
      limiteEmpleados: 1,
      limiteRevendedores: 2,
      diasDuracion: 30,
      plazos: [30, 60, 365],
      preciosPeriodos: {
        "30": 50_000,
        "60": 97_000,
        "365": 510_000,
      },
    },
  ]);

  assert.equal(planes.length, 1);
  assert.deepEqual(
    planes[0].periodos.map((periodo) => periodo.dias),
    [30, 60, 365],
  );
  assert.deepEqual(
    planes[0].periodos.map((periodo) => periodo.precioArs),
    [50_000, 97_000, 510_000],
  );
  assert.equal(etiquetaDuracion(60), "2 meses (60 días)");
});

test("la migración 89 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270134000000_planes_plazos.sql").trim(),
    leer("supabase/sql/fase89-planes-plazos.sql").trim(),
  );
});

test("la Fase 89 elimina el plazo 120 y agrega el catálogo de plazos", () => {
  const sql = leer("supabase/sql/fase89-planes-plazos.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /create table if not exists public\.planes_plazos/);
  assert.match(plano, /delete from public\.planes_plazos where dias = 120/);
  assert.match(plano, /precios_periodos = coalesce\(p\.precios_periodos, '\{\}'::jsonb\) - '120'/);
  assert.match(plano, /create or replace function public\.admin_set_plazo/);
  assert.match(plano, /create or replace function public\.admin_agregar_plazo/);
  assert.match(plano, /create or replace function public\.admin_editar_plazo/);
  assert.match(plano, /create or replace function public\.admin_eliminar_plazo/);
  assert.match(plano, /create or replace function public\.admin_eliminar_plan/);
  assert.match(plano, /con_suscripciones/);
  assert.match(plano, /'plazos', \(/);
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("la migración 90 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270135000000_devoluciones_ventas.sql").trim(),
    leer("supabase/sql/fase90-devoluciones-ventas.sql").trim(),
  );
});

test("la Fase 90 devuelve stock y audita sin borrar ventas", () => {
  const sql = leer("supabase/sql/fase90-devoluciones-ventas.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /add column if not exists devuelta_en timestamptz/);
  assert.match(plano, /add column if not exists devolucion_items jsonb/);
  assert.match(plano, /create or replace function public\.registrar_devolucion/);
  assert.match(plano, /security definer/);
  assert.match(plano, /stock_actual = p\.stock_actual \+ v_cantidad/);
  assert.match(plano, /producto_ajeno/);
  assert.match(plano, /p\.negocio_id = v_venta\.negocio_id/);
  assert.match(plano, /trg_venta_item_producto_negocio/);
  assert.match(plano, /insert into public\.audit_log/);
  assert.match(plano, /grant execute on function public\.registrar_devolucion/);
  assert.doesNotMatch(plano, /delete from public\.ventas|truncate/i);
  assert.doesNotMatch(plano, /oculto\s*=|activo\s*=/);
  assert.match(plano, /notify pgrst, 'reload schema'/);
});

test("la migración 92 es idéntica al SQL del editor", () => {
  assert.equal(
    leer("supabase/migrations/20270137000000_tenencia_revendedoras.sql").trim(),
    leer("supabase/sql/fase92-tenencia-revendedoras.sql").trim(),
  );
});

test("la Fase 92 crea tenencia por revendedora sin tocar el stock total", () => {
  const sql = leer("supabase/sql/fase92-tenencia-revendedoras.sql");
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /create table if not exists public\.tenencia_movimientos/);
  assert.match(plano, /create table if not exists public\.tenencia_saldos/);
  assert.match(plano, /enable row level security/);
  assert.match(
    plano,
    /revoke all on table public\.tenencia_movimientos from anon, authenticated/,
  );
  assert.match(plano, /create trigger trg_tenencia_venta_item/);
  assert.match(plano, /after insert on public\.venta_items/);
  assert.match(plano, /create or replace function public\.asignar_tenencia/);
  assert.match(plano, /create or replace function public\.devolver_tenencia/);
  assert.match(plano, /create or replace function public\.admin_tenencias/);
  assert.match(plano, /security definer/);
  // El trigger descuenta tenencia, nunca el stock total.
  assert.doesNotMatch(plano, /update public\.productos/);
  // Regresión Fase 92: el excluded.cantidad del trigger viene negativo, así que
  // el saldo se actualiza sumándolo (restarlo lo incrementaba por error).
  assert.match(plano, /\+ excluded\.cantidad/);
  assert.doesNotMatch(plano, /- excluded\.cantidad/);
  assert.match(plano, /notify pgrst, 'reload schema'/);
});
