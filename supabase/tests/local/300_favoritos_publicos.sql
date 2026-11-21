-- ============================================================================
-- 300_favoritos_publicos.sql — VERIFICACIÓN REAL DE LA FASE 60
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 59, más:
--   * supabase/sql/fase60-favoritos-publicos.sql   (dos veces)
--
-- Qué verifica (Fase 60 — favoritos públicos):
--   * Tabla agregada + índice.
--   * Registrar: suma 1, el freno de 3 s no duplica, y sólo productos públicos.
--   * Top público: umbral, orden y filtro de ocultos/sin stock.
--   * Ranking de /admin: sólo la dueña; incluye productos ocultos.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f60_checks (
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
    insert into pg_temp.f60_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA
-- ============================================================================
do $t$
declare
    v_tabla bigint;
    v_idx   bigint;
begin
    raise notice '--- 1. Estructura ---';

    select count(*) into v_tabla
      from information_schema.tables
     where table_schema = 'public' and table_name = 'favoritos_producto';
    perform pg_temp.ok(v_tabla = 1, 'existe la tabla favoritos_producto');

    select count(*) into v_idx
      from pg_indexes
     where schemaname = 'public' and indexname = 'idx_favoritos_negocio_total';
    perform pg_temp.ok(v_idx = 1, 'existe el índice por negocio y total');
end;
$t$;

-- ============================================================================
-- 2. REGISTRAR CON FRENO
-- ============================================================================
do $t$
declare
    v_slug text := 'paula-m-control';
    v_p1   uuid;
    v_p2   uuid;
    v_res  jsonb;
begin
    raise notice '--- 2. Registrar favorito ---';

    select p.id into v_p1 from public.productos p
     where p.negocio_id = (select id from public.negocios where slug = v_slug)
       and p.activo and p.stock_actual > 0
     order by p.created_at, p.id limit 1 offset 0;
    select p.id into v_p2 from public.productos p
     where p.negocio_id = (select id from public.negocios where slug = v_slug)
       and p.activo and p.stock_actual > 0
     order by p.created_at, p.id limit 1 offset 1;

    select public.registrar_favorito_publico(v_slug, v_p1) into v_res;
    perform pg_temp.ok((v_res->>'ok')::boolean, 'registra el favorito');
    perform pg_temp.ok((v_res->>'total')::int = 1, 'arranca en 1');

    -- Segundo toque inmediato: el freno de 3 s no duplica.
    select public.registrar_favorito_publico(v_slug, v_p1) into v_res;
    perform pg_temp.ok((v_res->>'total')::int = 1, 'el freno de 3 s no duplica');

    -- Pasado el freno, suma.
    update public.favoritos_producto
       set ultimo_incremento = now() - interval '5 seconds'
     where producto_id = v_p1;
    select public.registrar_favorito_publico(v_slug, v_p1) into v_res;
    perform pg_temp.ok((v_res->>'total')::int = 2, 'pasado el freno vuelve a sumar');

    -- Producto sin stock: no se registra.
    update public.productos set stock_actual = 0 where id = v_p2;
    select public.registrar_favorito_publico(v_slug, v_p2) into v_res;
    perform pg_temp.ok(
        (v_res->>'ok')::boolean is false and v_res->>'motivo' = 'no_publico',
        'un producto sin stock no se registra'
    );
    update public.productos
       set stock_actual = 5
     where id = v_p2;
end;
$t$;

-- ============================================================================
-- 3. TOP PÚBLICO
-- ============================================================================
do $t$
declare
    v_slug text := 'paula-m-control';
    v_neg  uuid;
    v_p1   uuid;
    v_p2   uuid;
    v_p3   uuid;
    v_top  jsonb;
begin
    raise notice '--- 3. Top público ---';

    select id into v_neg from public.negocios where slug = v_slug;
    select p.id into v_p1 from public.productos p
     where p.negocio_id = v_neg and p.activo
     order by p.created_at, p.id limit 1 offset 0;
    select p.id into v_p2 from public.productos p
     where p.negocio_id = v_neg and p.activo
     order by p.created_at, p.id limit 1 offset 1;
    select p.id into v_p3 from public.productos p
     where p.negocio_id = v_neg and p.activo
     order by p.created_at, p.id limit 1 offset 2;

    update public.favoritos_producto set total = 5 where producto_id = v_p1;
    insert into public.favoritos_producto (producto_id, negocio_id, total)
    values (v_p2, v_neg, 3)
    on conflict (producto_id) do update set total = 3;
    insert into public.favoritos_producto (producto_id, negocio_id, total, ultimo_incremento)
    values (v_p3, v_neg, 10, now() - interval '10 seconds')
    on conflict (producto_id) do update set total = 10;

    update public.productos set oculto = true, oculto_hasta = null where id = v_p3;

    select public.catalogo_favoritos_top(v_slug, 8, 3) into v_top;
    perform pg_temp.ok(
        jsonb_array_length(v_top->'productos') = 2,
        'el top excluye el producto oculto'
    );
    perform pg_temp.ok(
        v_top->'productos'->0->>'id' = v_p1::text,
        'el top ordena por favoritos (el de 5 primero)'
    );
    perform pg_temp.ok(
        (v_top->'productos'->0->>'favoritos')::int = 5,
        'el top devuelve el contador'
    );

    select public.catalogo_favoritos_top(v_slug, 8, 5) into v_top;
    perform pg_temp.ok(
        jsonb_array_length(v_top->'productos') = 1,
        'el umbral filtra los que tienen menos'
    );

    update public.productos set oculto = false, oculto_hasta = null where id = v_p3;
end;
$t$;

-- ============================================================================
-- 4. RANKING (SOLO DUEÑA)
-- ============================================================================
do $t$
declare
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_fila     jsonb;
begin
    raise notice '--- 4. Ranking ---';

    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text,
        true
    );
    select public.favoritos_ranking(20) into v_fila;
    perform pg_temp.ok((v_fila->>'ok')::boolean, 'la dueña puede ver el ranking');
    perform pg_temp.ok(
        jsonb_array_length(v_fila->'productos') = 3,
        'el ranking incluye todos los productos con favoritos'
    );

    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_empleada, 'role', 'authenticated')::text,
        true
    );
    select public.favoritos_ranking(20) into v_fila;
    perform pg_temp.ok(
        (v_fila->>'ok')::boolean is false and v_fila->>'motivo' = 'no_autorizado',
        'una empleada no ve el ranking'
    );

    perform set_config('request.jwt.claims', '{}', true);

    -- Limpieza.
    delete from public.favoritos_producto
     where negocio_id = (select id from public.negocios where slug = 'paula-m-control');
end;
$t$;

-- ============================================================================
-- CIERRE
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f60_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'FAVORITOS PÚBLICOS (FASE 60): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
