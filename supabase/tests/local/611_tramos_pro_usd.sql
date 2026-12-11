-- ============================================================================
-- 611_tramos_pro_usd.sql — VERIFICACIÓN LOCAL DE LA FASE 114
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL (.pgtest). No ejecutar en Supabase remoto.
--
-- Requisitos: Fases 110–113 + `fase114-tramos-pro-usd.sql`.
--
-- Verifica:
--   * edición de USD/tasa/etiqueta por SuperAdmin;
--   * ARS calculado y aplicado solo a cupos nuevos;
--   * `pro_cupos.precio_ars` y `suscripciones.precio_pactado_ars` existentes
--     permanecen intactos;
--   * contador público con USD/tasa;
--   * permisos y validaciones.
--
-- Todo corre en una transacción y termina con ROLLBACK.
-- ============================================================================

begin;

set client_min_messages = notice;

create table if not exists pg_temp.pro114_checks (
    orden serial primary key,
    mensaje text not null
);

create or replace function pg_temp.ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la verificación: %', p_mensaje;
    end if;
    insert into pg_temp.pro114_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- Superadmin de la plataforma.
select set_config(
    'request.jwt.claim.sub',
    '44444444-4444-4444-4444-444444444444',
    true
);

do $fixture$
declare
    v_negocio uuid;
    v_res     jsonb;
begin
    insert into public.negocios (nombre_negocio, dueno_id)
    values ('QA USD existente', '11111111-1111-1111-1111-111111111111')
    returning id into v_negocio;

    v_res := public.contratar_plan_pro(
        v_negocio, 30, null, 'alias.qa', null, 'QA-USD-EXISTENTE'
    );

    perform pg_temp.ok(
        coalesce((v_res->>'ok')::boolean, false),
        'se creó el cupo existente de prueba'
    );
end
$fixture$;

-- Snapshot del cupo y de la suscripción que NO deben cambiar.
create table pg_temp.pro114_cupos_antes as
select negocio_id, numero, tramo, precio_ars, estado
  from public.pro_cupos
 where negocio_id in (
       select id from public.negocios where nombre_negocio = 'QA USD existente'
 );

create table pg_temp.pro114_susc_antes as
select s.negocio_id, s.cupo_numero, s.tramo, s.precio_pactado_ars,
       s.precio_pactado_hasta, s.precio_origen
  from public.suscripciones s
  join public.negocios n on n.id = s.negocio_id
 where n.nombre_negocio = 'QA USD existente';

do $editar$
declare
    v_ultimo bigint;
    v_tramo  integer;
    v_res    jsonb;
    v_fila   public.pro_tramos%rowtype;
    v_negocio_nuevo uuid;
begin
    select ultimo_numero into v_ultimo from public.pro_contador where id;
    v_tramo := public.tramo_pro(v_ultimo + 1);

    v_res := public.admin_guardar_tramo_pro(
        v_tramo, 18, 1200, 'Tramo QA USD', 'Prueba local 114'
    );

    perform pg_temp.ok(coalesce((v_res->>'ok')::boolean, false),
        'el superadmin editó el tramo');
    perform pg_temp.ok((v_res->>'precio_ars')::numeric = 21600,
        'ARS calculado = USD × tasa');
    perform pg_temp.ok((v_res->>'precio_usd')::numeric = 18,
        'USD guardado');
    perform pg_temp.ok((v_res->>'ars_por_usd')::numeric = 1200,
        'tasa guardada');

    select * into v_fila from public.pro_tramos where tramo = v_tramo;
    perform pg_temp.ok(v_fila.precio_ars = 21600, 'pro_tramos.precio_ars actualizado');
    perform pg_temp.ok(v_fila.precio_usd = 18, 'pro_tramos.precio_usd actualizado');
    perform pg_temp.ok(v_fila.ars_por_usd = 1200, 'pro_tramos.ars_por_usd actualizado');

    -- Snapshot existente: idéntico.
    perform pg_temp.ok(
        not exists (
            select 1
              from pg_temp.pro114_cupos_antes a
              full join public.pro_cupos c
                on c.negocio_id = a.negocio_id
               and c.numero is not distinct from a.numero
             where c.negocio_id = a.negocio_id
               and (
                   c.tramo is distinct from a.tramo
                   or c.precio_ars is distinct from a.precio_ars
                   or c.estado is distinct from a.estado
               )
        ),
        'pro_cupos.precio_ars existente NO cambió'
    );
    perform pg_temp.ok(
        not exists (
            select 1
              from pg_temp.pro114_susc_antes a
              join public.suscripciones s on s.negocio_id = a.negocio_id
             where s.cupo_numero is distinct from a.cupo_numero
                or s.tramo is distinct from a.tramo
                or s.precio_pactado_ars is distinct from a.precio_pactado_ars
                or s.precio_pactado_hasta is distinct from a.precio_pactado_hasta
                or s.precio_origen is distinct from a.precio_origen
        ),
        'suscripciones.precio_pactado_ars existente NO cambió'
    );

    -- Contador público con USD/tasa.
    v_res := public.contador_pro_publico();
    perform pg_temp.ok((v_res->>'precio_ars')::numeric = 21600,
        'contador público expone el ARS nuevo');
    perform pg_temp.ok((v_res->>'precio_usd')::numeric = 18,
        'contador público expone el USD nuevo');
    perform pg_temp.ok((v_res->>'ars_por_usd')::numeric = 1200,
        'contador público expone la tasa');

    -- Un cupo NUEVO sí toma el precio nuevo.
    insert into public.negocios (nombre_negocio, dueno_id)
    values ('QA USD nuevo', '11111111-1111-1111-1111-111111111111')
    returning id into v_negocio_nuevo;

    v_res := public.contratar_plan_pro(
        v_negocio_nuevo, 30, null, 'alias.qa', null, 'QA-USD-NUEVO'
    );
    perform pg_temp.ok(coalesce((v_res->>'ok')::boolean, false),
        'se creó el cupo nuevo');
    perform pg_temp.ok((v_res->>'precio_ars')::numeric = 21600,
        'el cupo nuevo toma el ARS nuevo');

    -- La fila nueva de suscripción tiene el precio nuevo.
    perform pg_temp.ok(
        exists (
            select 1
              from public.suscripciones s
              join public.negocios n on n.id = s.negocio_id
             where n.nombre_negocio = 'QA USD nuevo'
               and s.precio_pactado_ars = 21600
        ),
        'la suscripción nueva snapshot 21600'
    );
end
$editar$;

-- No-superadmin no puede editar.
do $guard$
declare
    v_res jsonb;
begin
    perform set_config(
        'request.jwt.claim.sub',
        '11111111-1111-1111-1111-111111111111',
        true
    );
    v_res := public.admin_guardar_tramo_pro(1, 10, 1000, null, null);
    perform pg_temp.ok(v_res->>'motivo' = 'no_superadmin',
        'una dueña NO puede editar tramos');
end
$guard$;

-- Validaciones del SuperAdmin.
do $valid$
declare
    v_res jsonb;
begin
    perform set_config(
        'request.jwt.claim.sub',
        '44444444-4444-4444-4444-444444444444',
        true
    );

    v_res := public.admin_guardar_tramo_pro(1, 0, 1000, null, null);
    perform pg_temp.ok(v_res->>'motivo' = 'precio_usd_invalido',
        'rechaza USD <= 0');

    v_res := public.admin_guardar_tramo_pro(1, 10, 0, null, null);
    perform pg_temp.ok(v_res->>'motivo' = 'tasa_invalida',
        'rechaza tasa <= 0');

    v_res := public.admin_guardar_tramo_pro(9, 10, 1000, null, null);
    perform pg_temp.ok(v_res->>'motivo' = 'tramo_invalido',
        'rechaza tramo fuera de 1–4');
end
$valid$;

-- Permisos básicos.
do $permisos$
begin
    perform pg_temp.ok(
        has_function_privilege('anon', 'public.contador_pro_publico()', 'EXECUTE'),
        'anon puede leer el contador público'
    );
    perform pg_temp.ok(
        not has_function_privilege('anon',
            'public.admin_guardar_tramo_pro(integer, numeric, numeric, text, text)',
            'EXECUTE'),
        'anon NO puede editar tramos'
    );
    perform pg_temp.ok(
        has_function_privilege('authenticated',
            'public.admin_guardar_tramo_pro(integer, numeric, numeric, text, text)',
            'EXECUTE'),
        'authenticated tiene el grant (la RPC valida superadmin)'
    );
end
$permisos$;

do $cierre$
declare
    v_total integer;
begin
    select count(*) into v_total from pg_temp.pro114_checks;
    raise notice 'TODO OK — Fase 114 verificada (% aserciones).', v_total;
end
$cierre$;

rollback;
