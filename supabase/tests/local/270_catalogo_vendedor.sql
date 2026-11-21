-- ============================================================================
-- 270_catalogo_vendedor.sql — VERIFICACIÓN REAL DE LA FASE 54
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 52, más:
--   * supabase/sql/fase54-vendedor-rol.sql   (dos veces: idempotencia)
--
-- Qué verifica (Fase 54 — rol del vendedor de un link):
--   * `catalogo_vendedor_json(slug, ref)` devuelve `{nombre, telefono, rol}`.
--   * Dueña → 'admin'; empleada → 'empleado'; revendedora → 'revendedor'.
--   * Un usuario que no es miembro, un UUID nulo y un slug inexistente → null.
--   * `anon` puede ejecutar la función.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f54_checks (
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
    insert into pg_temp.f54_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 0. MIEMBROS DE PRUEBA
-- ============================================================================
do $t$
declare
    v_negocio  uuid;
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_revended uuid := '33333333-3333-3333-3333-333333333333';
begin
    select id into v_negocio from public.negocios where slug = 'paula-m-control';

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    select v_negocio, v_admin, 'admin', true
     where not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_negocio and usuario_id = v_admin
     );

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    select v_negocio, v_empleada, 'empleado', true
     where not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_negocio and usuario_id = v_empleada
     );

    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    select v_negocio, v_revended, 'revendedor', true
     where not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_negocio and usuario_id = v_revended
     );

    perform pg_temp.ok(v_negocio is not null, 'existe el negocio de prueba');
end;
$t$;

-- ============================================================================
-- 1. ROL POR MIEMBRO
-- ============================================================================
do $t$
declare
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_revended uuid := '33333333-3333-3333-3333-333333333333';
    v_fila     jsonb;
begin
    raise notice '--- 1. catalogo_vendedor_json ---';

    select public.catalogo_vendedor_json('paula-m-control', v_admin) into v_fila;
    perform pg_temp.ok(v_fila->>'rol' = 'admin', 'la dueña devuelve rol admin');
    perform pg_temp.ok(v_fila->>'nombre' = 'Paula', 'la dueña devuelve su nombre');

    select public.catalogo_vendedor_json('paula-m-control', v_empleada) into v_fila;
    perform pg_temp.ok(v_fila->>'rol' = 'empleado', 'la empleada devuelve rol empleado');

    select public.catalogo_vendedor_json('paula-m-control', v_revended) into v_fila;
    perform pg_temp.ok(
        v_fila->>'rol' = 'revendedor',
        'la revendedora devuelve rol revendedor'
    );
    perform pg_temp.ok(v_fila->>'nombre' = 'Revendedora', 'la revendedora trae su nombre');
end;
$t$;

-- ============================================================================
-- 2. CASOS NULOS
-- ============================================================================
do $t$
declare
    v_fila jsonb;
begin
    raise notice '--- 2. Casos nulos ---';

    select public.catalogo_vendedor_json(
        'paula-m-control',
        '99999999-9999-9999-9999-999999999999'
    ) into v_fila;
    perform pg_temp.ok(v_fila is null, 'un usuario que no es miembro devuelve null');

    select public.catalogo_vendedor_json('paula-m-control', null) into v_fila;
    perform pg_temp.ok(v_fila is null, 'un ref nulo devuelve null');

    select public.catalogo_vendedor_json(
        'no-existe',
        '11111111-1111-1111-1111-111111111111'
    ) into v_fila;
    perform pg_temp.ok(v_fila is null, 'un slug inexistente devuelve null');
end;
$t$;

-- ============================================================================
-- 3. PERMISOS
-- ============================================================================
do $t$
begin
    raise notice '--- 3. Permisos ---';

    perform pg_temp.ok(
        has_function_privilege(
            'anon',
            'public.catalogo_vendedor_json(text, uuid)',
            'EXECUTE'
        ),
        'anon puede ejecutar catalogo_vendedor_json'
    );
    perform pg_temp.ok(
        has_function_privilege(
            'authenticated',
            'public.catalogo_vendedor_json(text, uuid)',
            'EXECUTE'
        ),
        'authenticated puede ejecutar catalogo_vendedor_json'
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
    select count(*) into v_total from pg_temp.f54_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'ROL DEL VENDEDOR (FASE 54): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
