-- ============================================================================
-- 110_metricas_saas.sql — VERIFICACIÓN REAL DE LA FASE 12
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: base fresca con Fases 1, 2.1, 3, 4, 5, 6 y 9 aplicadas +
-- `supabase/sql/fase12-metricas-saas.sql` corrido dos veces.
--
-- Estrategia: TODO el test corre dentro de una transacción que termina en
-- ROLLBACK. Así se crean negocios/suscripciones de fixture para probar MRR,
-- trial y vencidos sin dejar basura ni tocar datos reales.
--
-- Cubre: estructura (jsonb/security definer/search_path/grants), permisos
-- (anon y authenticated normal → 42501; superadmin → OK), contrato JSON exacto
-- (9 claves, números, planes array), definiciones de MRR/activos/trial/vencidos,
-- counts globales, desglose por plan, idempotencia y ausencia de datos personales.
-- ============================================================================

begin;

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 0. INFRAESTRUCTURA DE TEST (temporal; se va con el ROLLBACK)
-- ----------------------------------------------------------------------------
create table pg_temp.mt_checks (
    orden    serial primary key,
    mensaje  text not null
);

create or replace function pg_temp.ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la verificación: %', p_mensaje;
    end if;
    insert into pg_temp.mt_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA, SEGURIDAD Y GRANTS
-- ============================================================================
do $t$
declare
    v_c          bigint;
    v_ret        text;
    v_sec        boolean;
    v_vol        text;
    v_conf       text;
    v_def        text;
    v_comentario text;
begin
    raise notice '--- 1. Estructura de admin_metricas_saas ---';

    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'admin_metricas_saas';
    perform pg_temp.ok(v_c = 1,
        'existe admin_metricas_saas (y la 2ª corrida no la duplicó)');

    select pg_get_function_result(p.oid), p.prosecdef, p.provolatile,
           array_to_string(p.proconfig, '|'), pg_get_functiondef(p.oid)
      into v_ret, v_sec, v_vol, v_conf, v_def
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'admin_metricas_saas';

    perform pg_temp.ok(v_ret = 'jsonb', 'la RPC devuelve jsonb');
    perform pg_temp.ok(v_sec, 'la RPC es SECURITY DEFINER');
    perform pg_temp.ok(v_vol = 's', 'la RPC es STABLE (sólo lee agregados)');
    perform pg_temp.ok(v_conf like '%search_path=public, pg_temp%',
        'la RPC tiene search_path = public, pg_temp');
    perform pg_temp.ok(position('es_superadmin' in v_def) > 0,
        'la RPC valida es_superadmin()');

    select description into v_comentario
      from pg_description
     where objoid = 'public.admin_metricas_saas()'::regprocedure
       and classoid = 'pg_proc'::regclass;
    perform pg_temp.ok(v_comentario is not null,
        'la RPC tiene comentario documentando el contrato');

    perform pg_temp.ok(
        has_function_privilege('authenticated', 'public.admin_metricas_saas()', 'execute'),
        'authenticated puede ejecutar la RPC (el cuerpo restringe a superadmin)');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.admin_metricas_saas()', 'execute'),
        'anon NO tiene permiso de ejecución sobre la RPC');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.admin_metricas_saas()', 'execute'),
        'PUBLIC/anon revocado correctamente');
end;
$t$;

-- ============================================================================
-- 2. PERMISOS: anon y authenticated normal → 42501; superadmin → OK
-- ============================================================================
do $t$
declare
    v_err_anon    text;
    v_err_normal  text;
    v_msg_normal  text;
    v_err_sin     text;
    v_json        jsonb;
    v_c           bigint;
    v_txt         text;
    v_mrr_tipo    text;
    v_counts_tipo text;
    v_planes_tipo text;
begin
    raise notice '--- 2. Permisos y contrato JSON ---';

    -- 2.1 anon: sin permiso de ejecución.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err_anon := null;
    begin
        execute 'select public.admin_metricas_saas()';
    exception when others then
        get stacked diagnostics v_err_anon = returned_sqlstate;
    end;
    execute 'reset role';

    -- 2.2 authenticated normal (Paula, admin de negocio): 42501 del cuerpo.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    v_err_normal := null;
    v_msg_normal := null;
    begin
        execute 'select public.admin_metricas_saas()';
    exception when others then
        get stacked diagnostics v_err_normal = returned_sqlstate,
                              v_msg_normal = message_text;
    end;

    -- 2.3 authenticated sin claims: tampoco es superadmin.
    perform set_config('request.jwt.claims', '{}', true);
    v_err_sin := null;
    begin
        execute 'select public.admin_metricas_saas()';
    exception when others then
        get stacked diagnostics v_err_sin = returned_sqlstate;
    end;

    -- 2.4 superadmin (4444): devuelve el JSON.
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select public.admin_metricas_saas()' into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_err_anon = '42501',
        'anon → 42501 (sin GRANT de ejecución)');
    perform pg_temp.ok(v_err_normal = '42501',
        'un authenticated normal (no superadmin) → 42501');
    perform pg_temp.ok(position('superadmin' in lower(coalesce(v_msg_normal, ''))) > 0,
        'el error de no-superadmin menciona superadmin');
    perform pg_temp.ok(v_err_sin = '42501',
        'authenticated sin claims → 42501 (no superadmin)');
    perform pg_temp.ok(v_json is not null, 'el superadmin obtiene el JSON de métricas');

    -- 2.5 Contrato exacto: 9 claves, números JSON y planes array.
    select count(*) into v_c from jsonb_object_keys(v_json);
    perform pg_temp.ok(v_c = 9, 'el JSON tiene exactamente 9 claves raíz');
    select count(*) into v_c
      from jsonb_object_keys(v_json) k
     where k not in ('mrr_usd', 'negocios_total', 'negocios_activos',
                     'negocios_trial', 'negocios_vencidos', 'ventas_total',
                     'clientes_total', 'productos_total', 'planes');
    perform pg_temp.ok(v_c = 0, 'las 9 claves son las del contrato (sin extras)');

    v_mrr_tipo    := jsonb_typeof(v_json->'mrr_usd');
    v_counts_tipo := jsonb_typeof(v_json->'negocios_total');
    v_planes_tipo := jsonb_typeof(v_json->'planes');
    perform pg_temp.ok(v_mrr_tipo = 'number', 'mrr_usd es número JSON (no string)');
    perform pg_temp.ok(v_counts_tipo = 'number', 'negocios_total es número JSON');
    perform pg_temp.ok(v_planes_tipo = 'array', 'planes es un array JSON');

    v_txt := v_json::text;
    perform pg_temp.ok(position('@' in v_txt) = 0,
        'las métricas no exponen emails (solo agregados)');
    perform pg_temp.ok(position('email' in lower(v_txt)) = 0,
        'las métricas no exponen la clave email');
    perform pg_temp.ok(position('dueno_id' in v_txt) = 0
                       and position('user_id' in v_txt) = 0,
        'las métricas no exponen dueños/user_id');
end;
$t$;

-- ============================================================================
-- 3. MÉTRICAS: MRR, TRIAL, VENCIDOS, COUNT Y PLANES (fixtures + rollback)
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_nego_otra  uuid;
    v_base       jsonb;
    v_m1         jsonb;
    v_m2         jsonb;
    v_c          bigint;
    v_ventas     bigint;
    v_clientes   bigint;
    v_productos  bigint;
    v_equipo_id  uuid;
    v_mayorista_id uuid;
    v_plan       jsonb;
begin
    raise notice '--- 3. Cálculo de métricas con fixtures ---';

    select id into v_nego_paula
      from public.negocios where slug = 'paula-m-control' order by creado_en limit 1;
    select id into v_nego_otra
      from public.negocios where slug = 'otras-ventas' order by creado_en limit 1;
    select id into v_equipo_id from public.planes where nombre = 'Equipo';
    select id into v_mayorista_id from public.planes where nombre = 'Mayorista';

    -- 3.1 Línea base: P y O tienen suscripción trial vigente (Fase 4).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select public.admin_metricas_saas()' into v_base;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    select count(*) into v_ventas    from public.ventas;
    select count(*) into v_clientes  from public.clientes;
    select count(*) into v_productos from public.productos;

    perform pg_temp.ok((v_base->>'mrr_usd')::numeric = 0,
        'sin suscripciones activas el MRR es 0');
    perform pg_temp.ok((v_base->>'negocios_activos')::int = 0,
        'las suscripciones trial no cuentan como activas');
    perform pg_temp.ok((v_base->>'negocios_trial')::int = 2,
        'los 2 negocios del seed están en trial vigente');
    perform pg_temp.ok((v_base->>'negocios_vencidos')::int = 0,
        'sin vencidos al inicio');
    perform pg_temp.ok((v_base->>'negocios_total')::int = 2,
        'negocios_total cuenta los 2 del seed');
    perform pg_temp.ok(v_base->'planes' = '[]'::jsonb,
        'planes es [] cuando no hay suscripciones activas');
    perform pg_temp.ok((v_base->>'ventas_total')::int = v_ventas
                       and (v_base->>'clientes_total')::int = v_clientes
                       and (v_base->>'productos_total')::int = v_productos,
        'los counts globales coinciden con las tablas');

    -- 3.2 Fixtures: 5 negocios nuevos (el trigger de Fase 4 crea su trial).
    insert into public.negocios (id, nombre_negocio, dueno_id) values
        ('a1000000-0000-4000-8000-000000000001', 'Metricas Activa Equipo',
         '66666666-6666-6666-6666-666666666666'),
        ('b1000000-0000-4000-8000-000000000002', 'Metricas Trial Vencido',
         '66666666-6666-6666-6666-666666666666'),
        ('c1000000-0000-4000-8000-000000000003', 'Metricas Activo Vencido',
         '66666666-6666-6666-6666-666666666666'),
        ('d1000000-0000-4000-8000-000000000004', 'Metricas Activa Mayorista',
         '66666666-6666-6666-6666-666666666666'),
        ('e1000000-0000-4000-8000-000000000005', 'Metricas Sin Suscripcion',
         '66666666-6666-6666-6666-666666666666');

    -- A: activa paga Equipo (USD 15) vigente.
    update public.suscripciones
       set plan_id = v_equipo_id,
           estado = 'activo',
           fecha_vencimiento = now() + interval '30 days'
     where negocio_id = 'a1000000-0000-4000-8000-000000000001';

    -- B: trial VENCIDO (no suma).
    update public.suscripciones
       set estado = 'trial',
           fecha_vencimiento = now() - interval '2 days'
     where negocio_id = 'b1000000-0000-4000-8000-000000000002';

    -- C: activo pero VENCIDO (no suma).
    update public.suscripciones
       set plan_id = v_mayorista_id,
           estado = 'activo',
           fecha_vencimiento = now() - interval '1 day'
     where negocio_id = 'c1000000-0000-4000-8000-000000000003';

    -- D: activa paga Mayorista (USD 30) vigente.
    update public.suscripciones
       set plan_id = v_mayorista_id,
           estado = 'activo',
           fecha_vencimiento = now() + interval '30 days'
     where negocio_id = 'd1000000-0000-4000-8000-000000000004';

    -- E: negocio SIN suscripción (cuenta como vencido).
    delete from public.suscripciones
     where negocio_id = 'e1000000-0000-4000-8000-000000000005';

    -- 3.3 Dos ejecuciones: mismo resultado (idempotente).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
    execute 'select public.admin_metricas_saas()' into v_m1;
    execute 'select public.admin_metricas_saas()' into v_m2;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_m1 = v_m2, 'dos ejecuciones seguidas devuelven el mismo JSON');

    -- 3.4 Estados: 7 negocios = 2 activos + 2 trial + 3 vencidos.
    perform pg_temp.ok((v_m1->>'negocios_total')::int = 7,
        'negocios_total = 7 (2 seed + 5 fixtures)');
    perform pg_temp.ok((v_m1->>'negocios_activos')::int = 2,
        'negocios_activos = 2 (A Equipo + D Mayorista)');
    perform pg_temp.ok((v_m1->>'negocios_trial')::int = 2,
        'negocios_trial = 2 (P y O, vigentes)');
    perform pg_temp.ok((v_m1->>'negocios_vencidos')::int = 3,
        'negocios_vencidos = 3 (trial vencido + activo vencido + sin suscripción)');
    perform pg_temp.ok(
        (v_m1->>'negocios_activos')::int
        + (v_m1->>'negocios_trial')::int
        + (v_m1->>'negocios_vencidos')::int
        = (v_m1->>'negocios_total')::int,
        'activos + trial + vencidos = total');

    -- 3.5 MRR: 15 (Equipo A) + 30 (Mayorista D) = 45; trial y vencidos no suman.
    perform pg_temp.ok((v_m1->>'mrr_usd')::numeric = 45,
        'MRR = 45 USD (solo activas vigentes; trial/vencidos no suman)');

    -- 3.6 Desglose por plan: Mayorista (30) antes que Equipo (15); cada uno 1 negocio.
    perform pg_temp.ok(jsonb_typeof(v_m1->'planes') = 'array',
        'planes sigue siendo array');
    perform pg_temp.ok(jsonb_array_length(v_m1->'planes') = 2,
        'hay 2 planes con suscripciones activas');
    v_plan := v_m1->'planes'->0;
    perform pg_temp.ok(v_plan->>'nombre' = 'Mayorista'
                       and (v_plan->>'precio_usd')::numeric = 30
                       and (v_plan->>'negocios')::int = 1
                       and (v_plan->>'mrr_usd')::numeric = 30,
        'primer plan: Mayorista 30 con 1 negocio y 30 de MRR');
    v_plan := v_m1->'planes'->1;
    perform pg_temp.ok(v_plan->>'nombre' = 'Equipo'
                       and (v_plan->>'precio_usd')::numeric = 15
                       and (v_plan->>'negocios')::int = 1
                       and (v_plan->>'mrr_usd')::numeric = 15,
        'segundo plan: Equipo 15 con 1 negocio y 15 de MRR');
    perform pg_temp.ok(
        not exists (
            select 1 from jsonb_array_elements(v_m1->'planes') x
             where x->>'nombre' = 'Emprendedor'
        ),
        'el plan de los trials (Emprendedor) NO aparece en planes');

    -- 3.7 Counts globales: no cambiaron con las fixtures de suscripción.
    perform pg_temp.ok((v_m1->>'ventas_total')::int = v_ventas,
        'ventas_total coincide con la tabla (no cambió con fixtures)');
    perform pg_temp.ok((v_m1->>'clientes_total')::int = v_clientes,
        'clientes_total coincide con la tabla');
    perform pg_temp.ok((v_m1->>'productos_total')::int = v_productos,
        'productos_total coincide con la tabla');

    -- 3.8 Tipos numéricos en los agregados y planes.
    perform pg_temp.ok(jsonb_typeof(v_m1->'mrr_usd') = 'number'
                       and jsonb_typeof(v_m1->'negocios_activos') = 'number'
                       and jsonb_typeof(v_m1->'planes'->0->'mrr_usd') = 'number'
                       and jsonb_typeof(v_m1->'planes'->0->'negocios') = 'number',
        'todos los agregados son números JSON (no strings)');
end;
$t$;

-- ============================================================================
-- 4. RESUMEN Y ROLLBACK (no deja fixtures)
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.mt_checks;
    if v_total < 15 then
        raise exception 'Se ejecutaron solo % verificaciones; se esperaban al menos 15', v_total;
    end if;
    raise notice '============================================================';
    raise notice 'MÉTRICAS SAAS (Fase 12): % verificaciones aprobadas', v_total;
    raise notice 'TODO OK';
    raise notice '============================================================';
end;
$t$;

select 'TODO OK — métricas SaaS verificadas (' ||
       (select count(*) from pg_temp.mt_checks) || ' aserciones)' as resultado;

-- El test entero se revierte: no queda ningún negocio/suscripción de fixture.
rollback;
