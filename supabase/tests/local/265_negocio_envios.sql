-- ============================================================================
-- 265_negocio_envios.sql — VERIFICACIÓN REAL DE LA FASE 52
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 47, más:
--   * supabase/sql/fase52-negocio-envios.sql   (dos veces: idempotencia)
--
-- Qué verifica (Fase 52 — texto de envíos del catálogo):
--   * `negocios.envios_texto` text nullable, 1..120 (trim).
--   * `catalogo_negocio_json` devuelve `envios_texto` con default cuando está
--     vacío/NULL y el valor cargado cuando existe.
--   * `catalogo_publico` incluye el negocio con el texto.
--   * El CHECK rechaza vacío y > 120 (23514).
--   * `anon` puede ejecutar la función pública del negocio.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f52_checks (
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
    insert into pg_temp.f52_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. COLUMNA Y CONSTRAINTS
-- ============================================================================
do $t$
declare
    v_tipo   text;
    v_null   text;
    v_check  bigint;
    v_negocio uuid;
begin
    raise notice '--- 1. Estructura de negocios.envios_texto ---';

    select data_type, is_nullable
      into v_tipo, v_null
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'negocios'
       and column_name  = 'envios_texto';

    perform pg_temp.ok(v_tipo = 'text', 'envios_texto es text');
    perform pg_temp.ok(v_null = 'YES', 'envios_texto es nullable');

    select count(*) into v_check
      from pg_constraint
     where conrelid = 'public.negocios'::regclass
       and conname  = 'negocios_envios_texto_valido';
    perform pg_temp.ok(v_check = 1, 'existe el CHECK de longitud');

    select id into v_negocio from public.negocios where slug = 'paula-m-control';
    perform pg_temp.ok(v_negocio is not null, 'existe el negocio de prueba');
end;
$t$;

-- ============================================================================
-- 2. RPC: DEFAULT Y VALOR CARGADO
-- ============================================================================
do $t$
declare
    v_negocio  uuid;
    v_texto    text;
    v_catalogo jsonb;
begin
    raise notice '--- 2. catalogo_negocio_json ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';

    -- Sin texto: default.
    update public.negocios set envios_texto = null where id = v_negocio;
    select public.catalogo_negocio_json(v_negocio)->>'envios_texto' into v_texto;
    perform pg_temp.ok(
        v_texto = 'Envíos a domicilio en zona de Alta Gracia',
        'sin texto devuelve el default'
    );

    -- Texto en blanco no se puede guardar (el CHECK lo rechaza; la app
    -- normaliza a NULL antes de escribir). Por eso el default sólo se prueba
    -- con NULL, que es el único estado "vacío" permitido en la tabla.

    -- Texto cargado: viaja tal cual (trim).
    update public.negocios set envios_texto = '  Envíos en el día  ' where id = v_negocio;
    select public.catalogo_negocio_json(v_negocio)->>'envios_texto' into v_texto;
    perform pg_temp.ok(v_texto = 'Envíos en el día', 'devuelve el texto del negocio');

    -- El catálogo público completo lo incluye.
    select public.catalogo_publico('paula-m-control') into v_catalogo;
    perform pg_temp.ok(
        v_catalogo->'negocio'->>'envios_texto' = 'Envíos en el día',
        'catalogo_publico incluye envios_texto del negocio'
    );

    -- Limpieza.
    update public.negocios set envios_texto = null where id = v_negocio;
end;
$t$;

-- ============================================================================
-- 3. CHECK: VACÍO Y > 120
-- ============================================================================
do $t$
declare
    v_negocio uuid;
    v_err     text;
begin
    raise notice '--- 3. CHECK de longitud ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';

    v_err := null;
    begin
        update public.negocios set envios_texto = '' where id = v_negocio;
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'texto vacío se rechaza (23514)');

    v_err := null;
    begin
        update public.negocios set envios_texto = repeat('x', 121) where id = v_negocio;
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'texto de 121 caracteres se rechaza (23514)');
end;
$t$;

-- ============================================================================
-- 4. PERMISOS
-- ============================================================================
do $t$
begin
    raise notice '--- 4. Permisos ---';

    perform pg_temp.ok(
        has_function_privilege('anon', 'public.catalogo_negocio_json(uuid)', 'EXECUTE'),
        'anon puede ejecutar catalogo_negocio_json'
    );
end;
$t$;

-- ============================================================================
-- CIERRE
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f52_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'TEXTO DE ENVÍOS (FASE 52): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
