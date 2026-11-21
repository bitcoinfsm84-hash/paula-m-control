-- ============================================================================
-- 310_radar_demanda.sql — VERIFICACIÓN REAL DE LA FASE 61
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 60, más:
--   * supabase/sql/fase61-radar-demanda.sql   (dos veces)
--
-- Qué verifica (Fase 61 — radar de demanda):
--   * Búsquedas sin resultado: registra, frena 10 minutos y suma al pasar.
--   * Búsquedas CON resultado no se registran.
--   * `radar_busquedas` y `radar_stock_quieto`: sólo la dueña.
--   * Stock quieto: incluye el producto sin ventas recientes, excluye el
--     vendido hace poco y los ocultos. Sin tocar contabilidad.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f61_checks (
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
    insert into pg_temp.f61_checks (mensaje) values (p_mensaje);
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
     where table_schema = 'public' and table_name = 'demanda_busquedas';
    perform pg_temp.ok(v_tabla = 1, 'existe la tabla demanda_busquedas');

    select count(*) into v_idx
      from pg_indexes
     where schemaname = 'public' and indexname = 'idx_demanda_busquedas_negocio';
    perform pg_temp.ok(v_idx = 1, 'existe el índice por negocio');
end;
$t$;

-- ============================================================================
-- 2. REGISTRO CON FRENO
-- ============================================================================
do $t$
declare
    v_slug text := 'paula-m-control';
    v_res  jsonb;
    v_fila public.demanda_busquedas%rowtype;
begin
    raise notice '--- 2. Registrar búsqueda sin resultado ---';

    select public.registrar_busqueda_publica(v_slug, '  medias   messi  ', 0) into v_res;
    perform pg_temp.ok((v_res->>'ok')::boolean, 'registra la búsqueda');
    perform pg_temp.ok((v_res->>'registrada')::boolean, 'la primera vez queda registrada');
    perform pg_temp.ok((v_res->>'veces')::int = 1, 'arranca en 1');

    -- Segundo intento inmediato: frena 10 minutos.
    select public.registrar_busqueda_publica(v_slug, 'medias messi', 0) into v_res;
    perform pg_temp.ok(
        (v_res->>'registrada')::boolean is false,
        'el freno de 10 min no vuelve a sumar'
    );
    perform pg_temp.ok((v_res->>'veces')::int = 1, 'sigue en 1');

    -- Pasado el freno, suma.
    update public.demanda_busquedas
       set ultima_vez = now() - interval '11 minutes'
     where texto_norm = 'medias messi';
    select public.registrar_busqueda_publica(v_slug, 'medias messi', 0) into v_res;
    perform pg_temp.ok((v_res->>'veces')::int = 2, 'pasado el freno vuelve a sumar');

    -- Con resultados: no se registra.
    select public.registrar_busqueda_publica(v_slug, 'zapatillas', 3) into v_res;
    perform pg_temp.ok(
        (v_res->>'registrada')::boolean is false
        and v_res->>'motivo' = 'con_resultados',
        'una búsqueda con resultados no se registra'
    );

    -- El texto quedó saneado.
    select * into v_fila
      from public.demanda_busquedas
     where negocio_id = (select id from public.negocios where slug = v_slug)
       and texto_norm = 'medias messi';
    perform pg_temp.ok(v_fila.texto = 'medias messi', 'el texto se sanea (espacios)');
end;
$t$;

-- ============================================================================
-- 3. RADAR DE BÚSQUEDAS (SOLO DUEÑA)
-- ============================================================================
do $t$
declare
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_fila     jsonb;
begin
    raise notice '--- 3. Radar de búsquedas ---';

    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text,
        true
    );
    select public.radar_busquedas(20) into v_fila;
    perform pg_temp.ok((v_fila->>'ok')::boolean, 'la dueña ve el radar de búsquedas');
    perform pg_temp.ok(
        jsonb_array_length(v_fila->'busquedas') = 1,
        'devuelve el término registrado'
    );
    perform pg_temp.ok(
        v_fila->'busquedas'->0->>'texto' = 'medias messi'
        and (v_fila->'busquedas'->0->>'veces')::int = 2,
        'devuelve el término con sus veces'
    );

    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_empleada, 'role', 'authenticated')::text,
        true
    );
    select public.radar_busquedas(20) into v_fila;
    perform pg_temp.ok(
        (v_fila->>'ok')::boolean is false and v_fila->>'motivo' = 'no_autorizado',
        'una empleada no ve el radar'
    );
    perform set_config('request.jwt.claims', '{}', true);
end;
$t$;

-- ============================================================================
-- 4. STOCK QUIETO
-- ============================================================================
do $t$
declare
    v_admin    uuid := '11111111-1111-1111-1111-111111111111';
    v_empleada uuid := '22222222-2222-2222-2222-222222222222';
    v_negocio  uuid;
    v_user     uuid;
    v_cliente  uuid;
    v_quieto   uuid := gen_random_uuid();
    v_vendido  uuid := gen_random_uuid();
    v_venta    uuid := gen_random_uuid();
    v_fila     jsonb;
begin
    raise notice '--- 4. Stock quieto ---';

    select id into v_negocio from public.negocios where slug = 'paula-m-control';
    select user_id into v_user from public.productos
     where negocio_id = v_negocio order by created_at, id limit 1;
    select id into v_cliente from public.clientes
     where negocio_id = v_negocio order by created_at, id limit 1;

    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_venta, precio_costo,
         stock_actual, activo, created_at, updated_at)
    values
        (v_quieto, v_user, v_negocio, 'Radar quieto', 'Accesorios', 1000, 500,
         4, true, now(), now()),
        (v_vendido, v_user, v_negocio, 'Radar vendido', 'Accesorios', 1000, 500,
         4, true, now(), now());

    insert into public.ventas (id, user_id, negocio_id, cliente_id, total, fecha)
    values (v_venta, v_user, v_negocio, v_cliente, 1000, now());

    insert into public.venta_items
        (id, user_id, negocio_id, venta_id, producto_id, nombre_producto,
         cantidad, precio_unitario, subtotal, created_at)
    values
        (gen_random_uuid(), v_user, v_negocio, v_venta, v_vendido, 'Radar vendido',
         1, 1000, 1000, now());

    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_admin, 'role', 'authenticated')::text,
        true
    );

    select public.radar_stock_quieto(45) into v_fila;
    perform pg_temp.ok((v_fila->>'ok')::boolean, 'la dueña ve el stock quieto');
    perform pg_temp.ok(
        exists (
            select 1 from jsonb_array_elements(v_fila->'productos') pr
             where pr->>'producto_id' = v_quieto::text
        ),
        'incluye el producto sin ventas recientes'
    );
    perform pg_temp.ok(
        not exists (
            select 1 from jsonb_array_elements(v_fila->'productos') pr
             where pr->>'producto_id' = v_vendido::text
        ),
        'excluye el producto vendido hace poco'
    );

    -- Oculto: no aparece.
    update public.productos set oculto = true where id = v_quieto;
    select public.radar_stock_quieto(45) into v_fila;
    perform pg_temp.ok(
        not exists (
            select 1 from jsonb_array_elements(v_fila->'productos') pr
             where pr->>'producto_id' = v_quieto::text
        ),
        'excluye el producto oculto'
    );
    update public.productos set oculto = false where id = v_quieto;

    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', v_empleada, 'role', 'authenticated')::text,
        true
    );
    select public.radar_stock_quieto(45) into v_fila;
    perform pg_temp.ok(
        (v_fila->>'ok')::boolean is false and v_fila->>'motivo' = 'no_autorizado',
        'una empleada no ve el stock quieto'
    );
    perform set_config('request.jwt.claims', '{}', true);

    -- Limpieza.
    delete from public.venta_items where venta_id = v_venta;
    delete from public.ventas where id = v_venta;
    delete from public.productos where id in (v_quieto, v_vendido);
end;
$t$;

-- ============================================================================
-- 5. LIMPIEZA DE BÚSQUEDAS
-- ============================================================================
do $t$
begin
    delete from public.demanda_busquedas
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
    select count(*) into v_total from pg_temp.f61_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'RADAR DE DEMANDA (FASE 61): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
