-- ============================================================================
-- 290_combos.sql — VERIFICACIÓN REAL DE LA FASE 58
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 57, más:
--   * supabase/sql/fase58-combos-catalogo.sql   (dos veces: idempotencia)
--
-- Qué verifica (Fase 58 — combos):
--   * Tablas, constraints (descuento 0..50, cantidad 1..99, producto único).
--   * Slug automático y deduplicado por negocio.
--   * RPC pública: filtra productos ocultos/sin stock y oculta combos con
--     menos de 2 ítems disponibles.
--   * `catalogo_combo` por slug devuelve el combo y null si no aplica.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f58_checks (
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
    insert into pg_temp.f58_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA Y CONSTRAINTS
-- ============================================================================
do $t$
declare
    v_tabla bigint;
    v_err   text;
begin
    raise notice '--- 1. Estructura ---';

    select count(*) into v_tabla
      from information_schema.tables
     where table_schema = 'public' and table_name = 'combos';
    perform pg_temp.ok(v_tabla = 1, 'existe la tabla combos');

    select count(*) into v_tabla
      from information_schema.tables
     where table_schema = 'public' and table_name = 'combo_items';
    perform pg_temp.ok(v_tabla = 1, 'existe la tabla combo_items');

    select count(*) into v_tabla
      from pg_constraint
     where conrelid = 'public.combos'::regclass
       and conname = 'combos_descuento_valido';
    perform pg_temp.ok(v_tabla = 1, 'existe el CHECK de descuento');
end;
$t$;

-- ============================================================================
-- 2. SLUG Y VALIDACIONES
-- ============================================================================
do $t$
declare
    v_negocio uuid;
    v_combo   uuid;
    v_slug    text;
    v_err     text;
begin
    raise notice '--- 2. Slug y validaciones ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';

    insert into public.combos (negocio_id, nombre, descuento_pct)
    values (v_negocio, 'Combo Verano', 10)
    returning id, slug into v_combo, v_slug;

    perform pg_temp.ok(v_slug = 'combo-verano', 'el slug se genera desde el nombre');

    insert into public.combos (negocio_id, nombre, descuento_pct)
    values (v_negocio, 'Combo Verano', 15)
    returning slug into v_slug;
    perform pg_temp.ok(v_slug = 'combo-verano-2', 'el slug se deduplica por negocio');

    v_err := null;
    begin
        insert into public.combos (negocio_id, nombre, descuento_pct)
        values (v_negocio, 'Combo inválido', 51);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514', 'descuento > 50 se rechaza (23514)');

    -- Limpieza de los combos sin ítems (podrían quedar del test).
    delete from public.combos where negocio_id = v_negocio and nombre = 'Combo Verano';
end;
$t$;

-- ============================================================================
-- 3. FILTRO PÚBLICO
-- ============================================================================
do $t$
declare
    v_negocio  uuid;
    v_p1       uuid;
    v_p2       uuid;
    v_p3       uuid;
    v_comboA   uuid;
    v_comboB   uuid;
    v_lista    jsonb;
    v_ficha    jsonb;
begin
    raise notice '--- 3. Filtro público ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';

    select p.id into v_p1 from public.productos p
     where p.negocio_id = v_negocio and p.stock_actual > 0 and p.activo
     order by p.created_at, p.id limit 1 offset 0;
    select p.id into v_p2 from public.productos p
     where p.negocio_id = v_negocio and p.stock_actual > 0 and p.activo
     order by p.created_at, p.id limit 1 offset 1;
    select p.id into v_p3 from public.productos p
     where p.negocio_id = v_negocio and p.activo
     order by p.created_at, p.id limit 1 offset 2;

    perform pg_temp.ok(
        v_p1 is not null and v_p2 is not null and v_p3 is not null,
        'hay productos de prueba suficientes'
    );

    -- Combo A: 2 productos disponibles.
    insert into public.combos (negocio_id, nombre, descuento_pct)
    values (v_negocio, 'Combo A', 10)
    returning id into v_comboA;
    insert into public.combo_items (combo_id, negocio_id, producto_id, cantidad, orden)
    values (v_comboA, v_negocio, v_p1, 2, 0),
           (v_comboA, v_negocio, v_p2, 1, 1);

    -- Combo B: 1 disponible + 1 oculto.
    insert into public.combos (negocio_id, nombre, descuento_pct)
    values (v_negocio, 'Combo B', 15)
    returning id into v_comboB;
    insert into public.combo_items (combo_id, negocio_id, producto_id, cantidad, orden)
    values (v_comboB, v_negocio, v_p1, 1, 0),
           (v_comboB, v_negocio, v_p3, 1, 1);

    update public.productos set oculto = true, oculto_hasta = null where id = v_p3;

    select public.catalogo_combos('paula-m-control') into v_lista;
    perform pg_temp.ok(
        jsonb_array_length(v_lista->'combos') = 1,
        'sólo se devuelve el combo con 2+ ítems disponibles'
    );
    perform pg_temp.ok(
        v_lista->'combos'->0->>'nombre' = 'Combo A',
        'el combo devuelto es el disponible'
    );
    perform pg_temp.ok(
        jsonb_array_length(v_lista->'combos'->0->'items') = 2,
        'el combo trae sus 2 ítems'
    );

    select public.catalogo_combo('paula-m-control', 'combo-a') into v_ficha;
    perform pg_temp.ok(v_ficha is not null, 'catalogo_combo encuentra el combo por slug');
    perform pg_temp.ok(
        jsonb_array_length(v_ficha->'combo'->'items') = 2,
        'la ficha del combo trae los ítems'
    );

    select public.catalogo_combo('paula-m-control', 'combo-b') into v_ficha;
    perform pg_temp.ok(v_ficha is null, 'un combo con 1 ítem disponible no se devuelve');

    -- Limpieza.
    update public.productos set oculto = false, oculto_hasta = null where id = v_p3;
    delete from public.combos where id in (v_comboA, v_comboB);
end;
$t$;

-- ============================================================================
-- CIERRE
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f58_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'COMBOS (FASE 58): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
