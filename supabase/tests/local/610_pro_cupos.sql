-- ============================================================================
-- 610_pro_cupos.sql — VERIFICACIÓN LOCAL DE LAS FASES 110 A 113
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos (en orden, sobre la base de prueba):
--   1. supabase/tests/local/00_bootstrap.sql
--   2. schema.sql
--   3. supabase/tests/local/01_seed_datos.sql
--   4. supabase/sql/multi-tenant-fase1.sql
--   5. supabase/sql/fase2-1-catalogo-publico.sql
--   6. supabase/sql/fase3-equipo-invitaciones.sql
--   7. supabase/sql/fase4-suscripciones.sql
--   8. supabase/sql/fase5-identidad-negocio.sql
--   9. supabase/sql/fase24-tools-saas.sql
--  10. supabase/sql/fase40-founders-lifetime.sql
--  11. supabase/sql/fase73-precios-planes.sql
--  12. supabase/sql/fase74-prueba-15-dias.sql
--  13. supabase/sql/fase78-planes-periodos.sql
--  14. supabase/sql/fase81-descuentos-periodos.sql
--  15. supabase/sql/fase89-planes-plazos.sql
--  16. supabase/sql/fase91-planes-usd-base.sql
--  17. supabase/sql/fase97-plan-pro-landing.sql
--  18. supabase/sql/fase98-planes-freemium-pro-premium.sql
--  19. supabase/sql/fase101-configuracion-cobro.sql
--  20. supabase/sql/fase102-codigos-gadu.sql
--  21. supabase/sql/fase107-codigos-gadu-fixes.sql
--  22. supabase/sql/fase109-puente-turnos-landing.sql
--  23. supabase/sql/fase110-paywall-negocios-alias.sql
--  24. supabase/sql/fase111-pro-cupos.sql
--  25. supabase/sql/fase112-suscripcion-pagos-garantia.sql
--  26. supabase/sql/fase113-metricas-contador-publico.sql
--
-- Cadena crítica antes de F98:
--   F78 (precios_periodos) → F81 (descuentos_periodos) → F89 (planes_plazos)
--   → F91 (planes.precio_base_usd) → F97 → F98.
-- Sin F91, F98 falla con `column "precio_base_usd" does not exist`; sin
-- F78/F81, F91 falla con `column p.precios_periodos does not exist`.
--
-- Verifica: cupos 1–20/21–40/41–60/61+, no reciclaje, grandfathering,
-- garantía de 20 días, reembolso prorrateado, MRR por precio pactado,
-- contador público y no-regresión de f4_panel_suscripcion_json.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 0. Infraestructura de test
-- ----------------------------------------------------------------------------
create table if not exists pg_temp.mt_checks (
    orden    serial primary key,
    mensaje  text not null
);

create table if not exists pg_temp.qa_ctx (
    k text primary key,
    v numeric not null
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

-- Superadmin de los seeds (4444…).
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);

-- ----------------------------------------------------------------------------
-- 1. Limpieza de corridas anteriores
-- ----------------------------------------------------------------------------
delete from public.negocios
 where nombre_negocio like 'QA PRO %'
    or nombre_negocio = 'QA PLAN';

insert into pg_temp.qa_ctx (k, v)
values
    ('cupo0',  (select ultimo_numero from public.pro_contador where id)),
    ('altas0', (select count(*) from public.pro_cupos where numero is not null))
on conflict (k) do update set v = excluded.v;

insert into pg_temp.qa_ctx (k, v) values ('cupo_base', (select v from pg_temp.qa_ctx where k = 'cupo0'))
on conflict (k) do update set v = excluded.v;

-- ----------------------------------------------------------------------------
-- 2. Paywall: privilegios por columna y trigger de consistencia
-- ----------------------------------------------------------------------------
do $paywall$
declare
    v_id      uuid;
    v_plan    boolean;
    v_landing boolean;
begin
    perform pg_temp.ok(
        not has_column_privilege('authenticated', 'public.negocios', 'plan_pro', 'UPDATE'),
        'authenticated NO puede UPDATE negocios.plan_pro'
    );
    perform pg_temp.ok(
        not has_column_privilege('authenticated', 'public.negocios', 'plan_codigo', 'UPDATE'),
        'authenticated NO puede UPDATE negocios.plan_codigo'
    );
    perform pg_temp.ok(
        not has_column_privilege('authenticated', 'public.negocios', 'landing_publicada', 'UPDATE'),
        'authenticated NO puede UPDATE negocios.landing_publicada'
    );
    perform pg_temp.ok(
        has_column_privilege('authenticated', 'public.negocios', 'nombre_negocio', 'UPDATE'),
        'authenticated SÍ puede UPDATE negocios.nombre_negocio'
    );

    insert into public.negocios (nombre_negocio, dueno_id)
    values ('QA PLAN', '11111111-1111-1111-1111-111111111111')
    returning id into v_id;

    -- Con el JWT de la dueña, el trigger debe rechazar el ascenso a Pro.
    perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
    begin
        update public.negocios set plan_pro = true where id = v_id;
        raise exception 'El trigger NO bloqueó plan_pro';
    exception when insufficient_privilege then
        null;
    end;
    perform set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);

    select plan_pro, landing_publicada
      into v_plan, v_landing
      from public.negocios
     where id = v_id;

    perform pg_temp.ok(v_plan is false, 'plan_pro quedó en false tras el intento');
    perform pg_temp.ok(v_landing is false, 'landing_publicada quedó en false');
end
$paywall$;

-- ----------------------------------------------------------------------------
-- 3. 61 altas Pro: ordinal, tramo y precio
-- ----------------------------------------------------------------------------
do $altas$
declare
    i               integer;
    v_base          bigint := (select v from pg_temp.qa_ctx where k = 'cupo_base')::bigint;
    v_id            uuid;
    v_res           jsonb;
    v_tramo_esp     smallint;
    v_precio_esp    numeric;
begin
    for i in 1..61 loop
        insert into public.negocios (nombre_negocio, dueno_id)
        values ('QA PRO ' || i, '11111111-1111-1111-1111-111111111111')
        returning id into v_id;

        v_res := public.contratar_plan_pro(v_id, 30, null, 'alias.qa', null, 'QA-' || i);

        perform pg_temp.ok(
            coalesce((v_res->>'ok')::boolean, false),
            'alta Pro ' || i || ' ok (motivo: ' || coalesce(v_res->>'motivo', '-')
                || ' ' || coalesce(v_res->>'detalle', '') || ')'
        );

        perform pg_temp.ok(
            (v_res->>'cupo_numero')::bigint = v_base + i,
            'cupo ordinal ' || i || ' = ' || (v_base + i)
        );

        v_tramo_esp := case
            when i <= 20 then 1::smallint
            when i <= 40 then 2::smallint
            when i <= 60 then 3::smallint
            else 4::smallint
        end;

        v_precio_esp := case
            when i <= 20 then 15000::numeric
            when i <= 40 then 20000::numeric
            when i <= 60 then 25000::numeric
            else 35000::numeric
        end;

        perform pg_temp.ok(
            (v_res->>'tramo')::smallint = v_tramo_esp,
            'tramo ' || i || ' = ' || v_tramo_esp
        );
        perform pg_temp.ok(
            (v_res->>'precio_ars')::numeric = v_precio_esp,
            'precio ' || i || ' = ' || v_precio_esp
        );
    end loop;
end
$altas$;

-- ----------------------------------------------------------------------------
-- 4. Contador y MRR con precio pactado
-- ----------------------------------------------------------------------------
do $metricas$
declare
    v_base      bigint := (select v from pg_temp.qa_ctx where k = 'cupo_base')::bigint;
    v_altas0    bigint := (select v from pg_temp.qa_ctx where k = 'altas0')::bigint;
    v_ultimo    bigint;
    v_cupos     bigint;
    v_mrr_total numeric;
    v_mrr_otros numeric;
begin
    select ultimo_numero into v_ultimo from public.pro_contador where id;
    perform pg_temp.ok(
        v_ultimo = v_base + 61,
        'contador en ' || (v_base + 61) || ' (encontró ' || v_ultimo || ')'
    );

    select count(*) into v_cupos from public.pro_cupos where numero is not null;
    perform pg_temp.ok(
        v_cupos = v_altas0 + 61,
        'cupos promocionales ' || (v_altas0 + 61) || ' (encontró ' || v_cupos || ')'
    );

    v_mrr_total := (public.admin_metricas_saas()->>'mrr_usd')::numeric;
    select coalesce(sum(coalesce(s.precio_pactado_ars, p.precio_usd)), 0)
      into v_mrr_otros
      from public.suscripciones s
      join public.planes p on p.id = s.plan_id
     where s.estado = 'activo'
       and (s.fecha_vencimiento is null or s.fecha_vencimiento >= current_date)
       and not s.es_lifetime
       and s.negocio_id not in (
           select id from public.negocios where nombre_negocio like 'QA PRO %'
       );

    perform pg_temp.ok(
        v_mrr_total - v_mrr_otros = 1235000,
        'MRR de las 61 altas = 1.235.000 (encontró ' || (v_mrr_total - v_mrr_otros) || ')'
    );

    perform pg_temp.ok(
        jsonb_array_length(public.admin_metricas_saas()->'por_tramo') = 4,
        'métricas exponen los 4 tramos'
    );
end
$metricas$;

-- ----------------------------------------------------------------------------
-- 5. Baja y reactivación: el cupo NO se recicla
-- ----------------------------------------------------------------------------
do $reciclaje$
declare
    v_base    bigint := (select v from pg_temp.qa_ctx where k = 'cupo_base')::bigint;
    v5        uuid;
    v62       uuid;
    v_res     jsonb;
    v_ultimo  bigint;
begin
    select id into v5 from public.negocios where nombre_negocio = 'QA PRO 5';

    v_res := public.admin_cancelar_suscripcion(v5, 'QA baja');
    perform pg_temp.ok(
        coalesce((v_res->>'ok')::boolean, false),
        'cancelar el cupo 5 ok'
    );

    insert into public.negocios (nombre_negocio, dueno_id)
    values ('QA PRO 62', '11111111-1111-1111-1111-111111111111')
    returning id into v62;

    v_res := public.contratar_plan_pro(v62, 30, null, 'alias.qa', null, 'QA-62');
    perform pg_temp.ok(
        (v_res->>'cupo_numero')::bigint = v_base + 62,
        'la baja no libera el cupo 5: la nueva alta toma el ' || (v_base + 62)
    );

    v_res := public.contratar_plan_pro(v5, 30, null, 'alias.qa', null, 'QA-5-bis');
    perform pg_temp.ok(
        (v_res->>'cupo_numero')::bigint = v_base + 5,
        'reactivar conserva el cupo ' || (v_base + 5)
    );

    select ultimo_numero into v_ultimo from public.pro_contador where id;
    perform pg_temp.ok(
        v_ultimo = v_base + 62,
        'contador en ' || (v_base + 62) || ' tras la reactivación'
    );
end
$reciclaje$;

-- ----------------------------------------------------------------------------
-- 6. Grandfathering: fuera del contador, precio $35.000
-- ----------------------------------------------------------------------------
do $grandfather$
declare
    v_base   bigint := (select v from pg_temp.qa_ctx where k = 'cupo_base')::bigint;
    v_gf     uuid;
    v_res    jsonb;
    v_ultimo bigint;
begin
    insert into public.negocios (nombre_negocio, dueno_id)
    values ('QA PRO GF', '11111111-1111-1111-1111-111111111111')
    returning id into v_gf;

    insert into public.pro_cupos (
        negocio_id, numero, tramo, precio_ars, origen, vigente_desde, vigente_hasta
    ) values (
        v_gf, null, 4, 35000, 'grandfathered',
        timezone('utc'::text, now()), null
    );

    v_res := public.contratar_plan_pro(v_gf, 30, null, 'alias.qa', null, 'QA-GF');
    perform pg_temp.ok(coalesce((v_res->>'ok')::boolean, false), 'alta grandfather ok');
    perform pg_temp.ok((v_res->>'cupo_numero') is null, 'grandfather no consume número');
    perform pg_temp.ok(
        (v_res->>'precio_ars')::numeric = 35000,
        'grandfather conserva 35.000'
    );

    select ultimo_numero into v_ultimo from public.pro_contador where id;
    perform pg_temp.ok(
        v_ultimo = v_base + 62,
        'el grandfather no mueve el contador'
    );
end
$grandfather$;

-- ----------------------------------------------------------------------------
-- 7. Garantía de 20 días y reembolso prorrateado
-- ----------------------------------------------------------------------------
do $garantia$
declare
    v1          uuid;
    v2          uuid;
    v_res       jsonb;
    v_estado    text;
    v_garantia  text;
    v_plan      uuid;
    v_plan_codigo text;
    v_free      uuid;
    v_landing   boolean;
    v_negativos integer;
begin
    select id into v1 from public.negocios where nombre_negocio = 'QA PRO 1';
    select id into v2 from public.negocios where nombre_negocio = 'QA PRO 2';

    -- Un Pro puede tener la landing publicada; el reembolso debe apagarla.
    update public.negocios
       set landing_publicada = true
     where id = v1;

    v_res := public.admin_reembolsar_primer_mes(v1, 'QA garantía', null);
    perform pg_temp.ok(
        coalesce((v_res->>'ok')::boolean, false),
        'reembolso dentro de la garantía ok (motivo: ' || coalesce(v_res->>'motivo', '-') || ')'
    );
    perform pg_temp.ok(
        (v_res->>'monto_reembolsado')::numeric = 15000,
        'reembolso = un mes prorrateado de 15.000'
    );

    select s.estado, s.garantia_estado, s.plan_id
      into v_estado, v_garantia, v_plan
      from public.suscripciones s
     where s.negocio_id = v1;

    select id into v_free from public.planes where codigo = 'freemium' limit 1;
    perform pg_temp.ok(v_plan = v_free, 'tras el reembolso queda en Freemium');
    perform pg_temp.ok(v_garantia = 'aprobada', 'garantía marcada como aprobada');

    select landing_publicada, plan_codigo
      into v_landing, v_plan_codigo
      from public.negocios where id = v1;
    perform pg_temp.ok(v_landing is false, 'landing_publicada apagada tras el reembolso');
    perform pg_temp.ok(v_plan_codigo = 'freemium', 'plan_codigo vuelve a freemium tras el reembolso');

    select count(*) into v_negativos
      from public.suscripcion_pagos
     where negocio_id = v1 and tipo = 'reembolso' and monto_ars < 0;
    perform pg_temp.ok(v_negativos = 1, 'un movimiento de reembolso negativo');

    v_res := public.admin_reembolsar_primer_mes(v1, 'QA garantía bis', null);
    perform pg_temp.ok(
        (v_res->>'motivo') = 'ya_reembolsado',
        'el segundo reembolso devuelve ya_reembolsado'
    );

    update public.suscripciones
       set garantia_hasta = timezone('utc'::text, now()) - interval '1 day'
     where negocio_id = v2;

    v_res := public.admin_reembolsar_primer_mes(v2, 'QA fuera', null);
    perform pg_temp.ok(
        (v_res->>'motivo') = 'fuera_de_garantia',
        'pasados los 20 días devuelve fuera_de_garantia'
    );
end
$garantia$;

-- ----------------------------------------------------------------------------
-- 8. No-regresión de f4_panel y resumen interno
-- ----------------------------------------------------------------------------
do $panel$
declare
    v_id     uuid;
    v_panel  jsonb;
    v_res    jsonb;
    v_item   jsonb;
begin
    select id into v_id from public.negocios where nombre_negocio = 'QA PRO 3';
    v_panel := public.f4_panel_suscripcion_json(v_id);

    perform pg_temp.ok(v_panel ? 'plan', 'f4_panel conserva plan');
    perform pg_temp.ok(v_panel ? 'suscripcion', 'f4_panel conserva suscripcion');
    perform pg_temp.ok(v_panel ? 'estado_efectivo', 'f4_panel conserva estado_efectivo');
    perform pg_temp.ok(v_panel ? 'limites', 'f4_panel conserva limites');

    v_res := public.admin_suscripciones_resumen();
    perform pg_temp.ok(coalesce((v_res->>'ok')::boolean, false), 'resumen SuperAdmin ok');
    perform pg_temp.ok(jsonb_array_length(v_res->'bloques') = 4, 'resumen con 4 bloques');

    select n into v_item
      from jsonb_array_elements(v_res->'negocios') n
     where n->>'nombre_negocio' = 'QA PRO 3';

    perform pg_temp.ok(
        (v_item->'ultimo_pago'->>'alias_usado') = 'alias.qa',
        'el resumen guarda el alias del último pago'
    );
end
$panel$;

-- ----------------------------------------------------------------------------
-- 9. Contador público y permisos anónimos
-- ----------------------------------------------------------------------------
do $publico$
declare
    v_base  bigint := (select v from pg_temp.qa_ctx where k = 'cupo_base')::bigint;
    v_altas0 bigint := (select v from pg_temp.qa_ctx where k = 'altas0')::bigint;
    v_json  jsonb;
begin
    perform pg_temp.ok(
        has_function_privilege('anon', 'public.contador_pro_publico()', 'EXECUTE'),
        'anon puede ejecutar el contador público'
    );

    v_json := public.contador_pro_publico();
    perform pg_temp.ok(
        (v_json->>'cupos_asignados')::bigint = v_base + 62,
        'contador público = ' || (v_base + 62)
    );
    perform pg_temp.ok(
        (v_json->>'altas_total')::bigint = v_altas0 + 62,
        'altas_total = ' || (v_altas0 + 62)
    );
    perform pg_temp.ok((v_json ? 'precio_ars'), 'el contador expone precio_ars');
    perform pg_temp.ok((v_json ? 'tramo'), 'el contador expone tramo');
end
$publico$;

-- ----------------------------------------------------------------------------
-- 10. Cierre
-- ----------------------------------------------------------------------------
do $cierre$
declare
    v_total integer;
begin
    select count(*) into v_total from pg_temp.mt_checks;
    raise notice 'TODO OK — Fases 110 a 113 verificadas (% aserciones).', v_total;
end
$cierre$;
