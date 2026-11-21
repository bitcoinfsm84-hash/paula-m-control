-- ============================================================================
-- 280_productos_ocultos.sql — VERIFICACIÓN REAL DE LA FASE 56
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 55, más:
--   * supabase/sql/fase56-productos-ocultos.sql   (dos veces: idempotencia)
--
-- Qué verifica (Fase 56 — ocultar con ojo + vencimiento):
--   * `productos.oculto` boolean not null default false y `oculto_hasta` date.
--   * Índice parcial por negocio.
--   * Oculto indefinido: no aparece en catalogo_publico / por UUID / por slug.
--   * Oculto con fecha futura: sigue oculto.
--   * Oculto con fecha pasada: vuelve a mostrarse solo (vencido).
--   * Mostrar (oculto=false): vuelve a aparecer.
--   * Stock y ventas no se tocan.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f56_checks (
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
    insert into pg_temp.f56_checks (mensaje) values (p_mensaje);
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
    v_def   text;
    v_hasta text;
    v_idx   bigint;
begin
    raise notice '--- 1. Estructura ---';

    select data_type, is_nullable, column_default
      into v_tipo, v_null, v_def
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'productos'
       and column_name  = 'oculto';

    perform pg_temp.ok(v_tipo = 'boolean', 'oculto es boolean');
    perform pg_temp.ok(v_null = 'NO', 'oculto es not null');
    perform pg_temp.ok(coalesce(v_def, '') like '%false%', 'oculto default false');

    select data_type into v_hasta
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'productos'
       and column_name  = 'oculto_hasta';
    perform pg_temp.ok(v_hasta = 'date', 'oculto_hasta es date');

    select count(*) into v_idx
      from pg_indexes
     where schemaname = 'public'
       and indexname = 'idx_productos_oculto';
    perform pg_temp.ok(v_idx = 1, 'existe el índice parcial de ocultos');
end;
$t$;

-- ============================================================================
-- 2. FILTRO PÚBLICO
-- ============================================================================
do $t$
declare
    v_negocio  uuid;
    v_producto uuid;
    v_slug     text;
    v_stock    numeric;
    v_lista    jsonb;
    v_ficha    jsonb;
begin
    raise notice '--- 2. Filtro en las RPC públicas ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';
    select p.id, p.slug, p.stock_actual
      into v_producto, v_slug, v_stock
      from public.productos p
     where p.negocio_id = v_negocio
       and p.activo = true
       and p.stock_actual > 0
       and p.slug is not null
     order by p.created_at, p.id
     limit 1;

    perform pg_temp.ok(v_producto is not null, 'hay un producto público de prueba');

    -- Aparece al inicio.
    select public.catalogo_publico('paula-m-control') into v_lista;
    perform pg_temp.ok(
        exists (
            select 1 from jsonb_array_elements(v_lista->'productos') pr
             where pr->>'id' = v_producto::text
        ),
        'el producto visible aparece en el catálogo'
    );

    -- Oculto indefinido: fuera de las 3 RPC.
    update public.productos set oculto = true, oculto_hasta = null where id = v_producto;

    select public.catalogo_publico('paula-m-control') into v_lista;
    perform pg_temp.ok(
        not exists (
            select 1 from jsonb_array_elements(v_lista->'productos') pr
             where pr->>'id' = v_producto::text
        ),
        'oculto indefinido no aparece en el listado'
    );

    select public.catalogo_producto_publico('paula-m-control', v_producto) into v_ficha;
    perform pg_temp.ok(v_ficha is null, 'oculto indefinido no tiene ficha por UUID');

    select public.catalogo_producto_publico_por_slug('paula-m-control', v_slug) into v_ficha;
    perform pg_temp.ok(v_ficha is null, 'oculto indefinido no tiene ficha por slug');

    -- Oculto con fecha futura: sigue oculto.
    update public.productos
       set oculto_hasta = current_date + 7
     where id = v_producto;

    select public.catalogo_producto_publico('paula-m-control', v_producto) into v_ficha;
    perform pg_temp.ok(v_ficha is null, 'oculto hasta una fecha futura sigue oculto');

    -- Oculto con fecha pasada: vuelve solo.
    update public.productos
       set oculto_hasta = current_date - 1
     where id = v_producto;

    select public.catalogo_producto_publico('paula-m-control', v_producto) into v_ficha;
    perform pg_temp.ok(v_ficha is not null, 'con la fecha vencida vuelve a mostrarse');

    -- Mostrar explícito.
    update public.productos set oculto = false, oculto_hasta = null where id = v_producto;

    select public.catalogo_producto_publico('paula-m-control', v_producto) into v_ficha;
    perform pg_temp.ok(v_ficha is not null, 'mostrar ahora lo devuelve al catálogo');

    -- No se tocó el stock.
    perform pg_temp.ok(
        (select stock_actual from public.productos where id = v_producto) = v_stock,
        'el stock no cambia al ocultar/mostrar'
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
    select count(*) into v_total from pg_temp.f56_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'PRODUCTOS OCULTOS (FASE 56): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
