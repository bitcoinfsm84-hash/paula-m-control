-- ============================================================================
-- 275_ventas_origen_ref.sql — VERIFICACIÓN REAL DE LA FASE 55
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 54, más:
--   * supabase/sql/fase35-referidos.sql   (ventas.creado_por, base de comisiones)
--   * supabase/sql/fase36-comisiones.sql  (para la regresión "sin comisiones")
--   * supabase/sql/fase55-ventas-origen-ref.sql   (dos veces: idempotencia)
--
-- Qué verifica (Fase 55 — atribución interna por link):
--   * `ventas.origen_ref` uuid nullable + índice.
--   * El trigger acepta un miembro activo del negocio.
--   * Rechaza un usuario que no es miembro (23514) en INSERT y UPDATE.
--   * Acepta NULL (venta sin link).
--   * Una empleada NO tiene rendimiento de comisiones ('no_revendedora').
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f55_checks (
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
    insert into pg_temp.f55_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA
-- ============================================================================
do $t$
declare
    v_tipo  text;
    v_null  text;
    v_idx   bigint;
    v_func  bigint;
begin
    raise notice '--- 1. Estructura de ventas.origen_ref ---';

    select data_type, is_nullable
      into v_tipo, v_null
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'ventas'
       and column_name  = 'origen_ref';

    perform pg_temp.ok(v_tipo = 'uuid', 'origen_ref es uuid');
    perform pg_temp.ok(v_null = 'YES', 'origen_ref es nullable');

    select count(*) into v_idx
      from pg_indexes
     where schemaname = 'public'
       and indexname = 'idx_ventas_negocio_origen_ref';
    perform pg_temp.ok(v_idx = 1, 'existe el índice por negocio y origen_ref');

    select count(*) into v_func
      from pg_proc
     where proname = 'ventas_validar_origen_ref';
    perform pg_temp.ok(v_func >= 1, 'existe la función de validación');
end;
$t$;

-- ============================================================================
-- 2. VALIDACIÓN POR TRIGGER
-- ============================================================================
do $t$
declare
    v_negocio  uuid;
    v_cliente  uuid;
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_ajeno    uuid := '99999999-9999-9999-9999-999999999999';
    v_venta    uuid := gen_random_uuid();
    v_err      text;
begin
    raise notice '--- 2. Trigger de origen_ref ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';
    select id into v_cliente
      from public.clientes
     where negocio_id = v_negocio
     order by created_at, id
     limit 1;

    perform pg_temp.ok(v_negocio is not null, 'existe el negocio de prueba');
    perform pg_temp.ok(v_cliente is not null, 'existe un cliente del negocio');

    -- Asegura la empleada como miembro activo.
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    select v_negocio, v_empleada, 'empleado', true
     where not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_negocio and usuario_id = v_empleada
     );

    -- 2.1 Un miembro activo es aceptado.
    insert into public.ventas (id, user_id, negocio_id, cliente_id, total,
                               origen_ref)
    values (v_venta, v_admin, v_negocio, v_cliente, 1000, v_empleada);
    perform pg_temp.ok(true, 'una venta con link de empleada se acepta');

    -- 2.2 Un usuario ajeno se rechaza.
    v_err := null;
    begin
        insert into public.ventas (id, user_id, negocio_id, cliente_id, total,
                                   origen_ref)
        values (gen_random_uuid(), v_admin, v_negocio, v_cliente, 1000, v_ajeno);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'un ref ajeno se rechaza al insertar (23514)');

    -- 2.3 Tampoco se puede cambiar a un ref ajeno.
    v_err := null;
    begin
        update public.ventas set origen_ref = v_ajeno where id = v_venta;
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'un ref ajeno se rechaza al actualizar (23514)');

    -- 2.4 NULL siempre es válido (venta sin link).
    update public.ventas set origen_ref = null where id = v_venta;
    perform pg_temp.ok(true, 'origen_ref NULL se acepta');

    -- Limpieza.
    delete from public.ventas where id = v_venta;
end;
$t$;

-- ============================================================================
-- 3. SIN COMISIONES PARA EMPLEADAS (REGRESIÓN)
-- ============================================================================
do $t$
declare
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_fila     jsonb;
begin
    raise notice '--- 3. Regresión de comisiones ---';

    -- La función exige sesión: nos hacemos pasar por la empleada.
    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_empleada, 'role', 'authenticated')::text,
        true
    );

    select public.calcular_rendimiento_revendedora(v_empleada) into v_fila;

    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(
        v_fila->>'ok' = 'false' and v_fila->>'motivo' = 'no_revendedora',
        'una empleada no tiene rendimiento de comisiones'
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
    select count(*) into v_total from pg_temp.f55_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'VENTAS POR LINK (FASE 55): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
