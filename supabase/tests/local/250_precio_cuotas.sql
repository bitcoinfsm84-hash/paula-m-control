-- ============================================================================
-- 250_precio_cuotas.sql — VERIFICACIÓN REAL DE LAS FASES 41 Y 42
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: haber corrido, en este orden, sobre la base de prueba:
--   1. supabase/tests/local/00_bootstrap.sql
--   2. schema.sql
--   3. supabase/tests/local/01_seed_datos.sql
--   4. supabase/sql/multi-tenant-fase1.sql
--   5. supabase/sql/fase2-1-catalogo-publico.sql
--   6. supabase/sql/fase3-equipo-invitaciones.sql
--   7. supabase/sql/fase4-suscripciones.sql
--   8. supabase/sql/fase5-identidad-negocio.sql
--   9. supabase/sql/fase6-invitaciones-link.sql
--  10. supabase/sql/fase10-consolidada.sql
--  11. supabase/sql/fase12-metricas-saas.sql
--  12. supabase/sql/fase13-slugs-productos.sql
--  13. supabase/sql/fase17-variantes-producto.sql
--  14. supabase/sql/fase18-tema-catalogo.sql
--  15. supabase/sql/fase24-tools-saas.sql
--  16. supabase/sql/fase34-catalogo-autovendible.sql
--  17. supabase/sql/fase40-founders-lifetime.sql
--  18. supabase/sql/fase41-precio-cuotas.sql
--  19. supabase/sql/fase42-cantidad-cuotas.sql   (dos veces cada una: idempotencia)
--
-- Qué verifica (Fase 41 + Fase 42 — plan en cuotas N x $M):
--   * `productos.precio_cuotas` numeric(12,2) nullable, default NULL, CHECK >= 0.
--   * `productos.cantidad_cuotas` integer nullable, CHECK > 0.
--     No hay CHECK cruzado a propósito (mismo criterio que precio_cuotas).
--   * El catálogo público (listado, ficha por UUID y ficha por slug) devuelve
--     `precio_cuotas` + `cantidad_cuotas` (16 claves, Fase 62 suma `imagenes`) y sigue sin exponer
--     `precio_costo`.
--   * Un producto sin plan devuelve `null` en ambas columnas (no 0).
--   * Coherencia del plan: `precio_cuotas = cantidad_cuotas * valor_cuota`.
--   * `precio_venta` conserva su valor: sigue siendo el precio de contado.
--   * `anon` puede leer el catálogo (es público) y tampoco ve el costo.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 0. INFRAESTRUCTURA DE TEST
-- ----------------------------------------------------------------------------
create table if not exists pg_temp.f41_checks (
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
    insert into pg_temp.f41_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA DE LA COLUMNA Y VALIDACIONES
-- ============================================================================
do $t$
declare
    v_tipo       text;
    v_precision  int;
    v_escala     int;
    v_nullable   text;
    v_default    text;
    v_check      bigint;
    v_err        text;
    v_c          bigint;
begin
    raise notice '--- 1. Estructura de productos.precio_cuotas ---';

    select data_type, numeric_precision, numeric_scale
      into v_tipo, v_precision, v_escala
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'productos'
       and column_name  = 'precio_cuotas';

    perform pg_temp.ok(v_tipo = 'numeric', 'precio_cuotas es numeric');
    perform pg_temp.ok(v_precision = 12 and v_escala = 2,
        'precio_cuotas es numeric(12,2)');

    select is_nullable, column_default
      into v_nullable, v_default
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'productos'
       and column_name  = 'precio_cuotas';

    perform pg_temp.ok(v_nullable = 'YES', 'precio_cuotas es nullable');
    perform pg_temp.ok(v_default is null,
        'precio_cuotas no tiene default (null = sólo contado)');

    select count(*) into v_check
      from pg_constraint
     where conrelid = 'public.productos'::regclass
       and conname  = 'productos_precio_cuotas_no_negativo';
    perform pg_temp.ok(v_check = 1, 'existe el CHECK de no negativo');

    -- Fase 42: cantidad de cuotas (N).
    select data_type, is_nullable
      into v_tipo, v_nullable
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'productos'
       and column_name  = 'cantidad_cuotas';
    perform pg_temp.ok(v_tipo = 'integer', 'cantidad_cuotas es integer');
    perform pg_temp.ok(v_nullable = 'YES', 'cantidad_cuotas es nullable');

    select count(*) into v_check
      from pg_constraint
     where conrelid = 'public.productos'::regclass
       and conname  = 'productos_cantidad_cuotas_positiva';
    perform pg_temp.ok(v_check = 1,
        'existe el CHECK de cantidad de cuotas > 0');

    -- Un valor negativo se rechaza (23514 = check_violation).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    v_err := null;
    begin
        insert into public.productos
            (id, user_id, negocio_id, nombre, categoria, precio_venta,
             precio_cuotas, stock_actual, activo)
        select gen_random_uuid(),
               '11111111-1111-1111-1111-111111111111',
               n.id,
               'Producto cuotas negativas',
               'Test',
               1000,
               -5,
               1,
               true
          from public.negocios n
         where n.slug = 'paula-m-control';
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514',
        'un precio en cuotas negativo se rechaza (23514)');

    -- La cantidad de cuotas tiene que ser > 0.
    v_err := null;
    begin
        insert into public.productos
            (id, user_id, negocio_id, nombre, categoria, precio_venta,
             precio_cuotas, cantidad_cuotas, stock_actual, activo)
        select gen_random_uuid(),
               '11111111-1111-1111-1111-111111111111',
               n.id,
               'Producto cuotas cero',
               'Test',
               1000,
               0,
               0,
               1,
               true
          from public.negocios n
         where n.slug = 'paula-m-control';
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23514',
        'cantidad de cuotas 0 se rechaza (23514)');

    -- Cero es válido en `precio_cuotas` (se usa como "sin cuotas" en algunos
    -- flujos), pero el contrato canónico es NULL.
    select count(*) into v_c
      from public.productos
     where precio_cuotas is not null;
    perform pg_temp.ok(v_c = 0,
        'la migración no tocó datos: ningún producto tiene precio_cuotas todavía');
end;
$t$;

-- ============================================================================
-- 2. CATÁLOGO PÚBLICO: `precio_cuotas` + `cantidad_cuotas` en las 3 RPC
-- ============================================================================
do $t$
declare
    v_nego_paula   uuid;
    v_prod         uuid := 'b0d00000-0000-4000-8000-000000000001';
    v_prod_slug    text;
    v_catalogo     jsonb;
    v_producto     jsonb;
    v_listado      jsonb;
    v_ficha_uuid   jsonb;
    v_ficha_slug   jsonb;
    v_claves       bigint;
    v_costo        bigint;
    v_valor        numeric;
    v_tipo_json    text;
    v_sin_cuotas   jsonb;
    v_contado      numeric;
    v_c           bigint;
begin
    raise notice '--- 2. Catálogo público con precio en cuotas ---';

    select n.id into v_nego_paula
      from public.negocios n where n.slug = 'paula-m-control'
     order by n.creado_en limit 1;

    select p.slug, p.precio_venta
      into v_prod_slug, v_contado
      from public.productos p
     where p.id = v_prod;
    perform pg_temp.ok(v_prod_slug is not null,
        'el producto de prueba tiene slug para la ficha pública');

    -- Plan de prueba: 3 x 100.000 = 300.000 (contado del seed = 280.000).
    update public.productos
       set cantidad_cuotas = 3,
           precio_cuotas = 300000
     where id = v_prod;
    perform pg_temp.ok(
        (select precio_cuotas = cantidad_cuotas * 100000
           from public.productos where id = v_prod),
        'el plan cumple la invariante precio_cuotas = N x valor_cuota');

    v_catalogo := public.catalogo_publico('paula-m-control');
    perform pg_temp.ok(v_catalogo is not null, 'catalogo_publico devuelve el negocio');

    select x into v_listado
      from jsonb_array_elements(v_catalogo->'productos') x
     where (x->>'id')::uuid = v_prod;
    perform pg_temp.ok(v_listado is not null, 'el producto aparece en el listado');

    v_valor := (v_listado->>'precio_cuotas')::numeric;
    perform pg_temp.ok(v_valor = 300000,
        'el listado devuelve precio_cuotas = 300000');
    perform pg_temp.ok((v_listado->>'cantidad_cuotas')::int = 3,
        'el listado devuelve cantidad_cuotas = 3');
    perform pg_temp.ok((v_listado->>'precio_venta')::numeric = v_contado,
        'precio_venta no cambió: sigue siendo el precio de contado');

    -- Contrato exacto: 16 claves y SIN precio_costo.
    select count(*) into v_claves from jsonb_object_keys(v_listado);
    perform pg_temp.ok(v_claves = 16,
        'cada producto del listado tiene exactamente 16 claves');
    select count(*) into v_costo
      from jsonb_object_keys(v_listado) k
     where k = 'precio_costo';
    perform pg_temp.ok(v_costo = 0,
        'el listado NO expone precio_costo');

    -- Ficha por UUID.
    v_ficha_uuid := public.catalogo_producto_publico('paula-m-control', v_prod);
    perform pg_temp.ok(v_ficha_uuid is not null, 'la ficha por UUID existe');
    perform pg_temp.ok(
        (v_ficha_uuid->'producto'->>'precio_cuotas')::numeric = 300000,
        'la ficha por UUID devuelve precio_cuotas');
    perform pg_temp.ok(
        (v_ficha_uuid->'producto'->>'cantidad_cuotas')::int = 3,
        'la ficha por UUID devuelve cantidad_cuotas');
    select count(*) into v_claves
      from jsonb_object_keys(v_ficha_uuid->'producto');
    perform pg_temp.ok(v_claves = 16, 'la ficha por UUID tiene 16 claves');
    select count(*) into v_costo
      from jsonb_object_keys(v_ficha_uuid->'producto') k
     where k = 'precio_costo';
    perform pg_temp.ok(v_costo = 0, 'la ficha por UUID NO expone precio_costo');

    -- Ficha por slug.
    v_ficha_slug := public.catalogo_producto_publico_por_slug(
        'paula-m-control', v_prod_slug);
    perform pg_temp.ok(v_ficha_slug is not null, 'la ficha por slug existe');
    perform pg_temp.ok(
        (v_ficha_slug->'producto'->>'precio_cuotas')::numeric = 300000,
        'la ficha por slug devuelve precio_cuotas');
    perform pg_temp.ok(
        (v_ficha_slug->'producto'->>'cantidad_cuotas')::int = 3,
        'la ficha por slug devuelve cantidad_cuotas');

    -- Producto sin plan → null en ambas columnas (no 0).
    select p.id into v_prod
      from public.productos p
     where p.negocio_id = v_nego_paula
       and p.activo
       and p.stock_actual > 0
       and p.precio_cuotas is null
       and p.cantidad_cuotas is null
     order by p.nombre
     limit 1;
    perform pg_temp.ok(v_prod is not null,
        'hay un segundo producto sin plan de cuotas');

    v_catalogo := public.catalogo_publico('paula-m-control');
    select x into v_sin_cuotas
      from jsonb_array_elements(v_catalogo->'productos') x
     where (x->>'id')::uuid = v_prod;
    v_tipo_json := jsonb_typeof(v_sin_cuotas->'precio_cuotas');
    perform pg_temp.ok(v_tipo_json = 'null',
        'un producto sin precio en cuotas devuelve JSON null (no 0)');
    v_tipo_json := jsonb_typeof(v_sin_cuotas->'cantidad_cuotas');
    perform pg_temp.ok(v_tipo_json = 'null',
        'un producto sin plan devuelve cantidad_cuotas JSON null');
end;
$t$;

-- ============================================================================
-- 3. AISLAMIENTO Y ROLES
-- ============================================================================
do $t$
declare
    v_anon      jsonb;
    v_costo     bigint;
    v_c         bigint;
    v_err       text;
    v_nombre    text;
begin
    raise notice '--- 3. Lectura anónima y aislamiento ---';

    -- `anon` puede leer el catálogo público (SECURITY DEFINER), sin costo.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'select public.catalogo_publico(''paula-m-control'')' into v_anon;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_anon is not null and v_anon->'productos' is not null,
        'anon puede leer el catálogo público');
    select count(*) into v_costo
      from jsonb_array_elements(v_anon->'productos') x,
           jsonb_object_keys(x) k
     where k = 'precio_costo';
    perform pg_temp.ok(v_costo = 0, 'anon NO ve precio_costo en ningún producto');

    -- Un slug inexistente devuelve null (no rompe).
    perform pg_temp.ok(public.catalogo_publico('slug-que-no-existe') is null,
        'un slug inexistente devuelve null');

    -- El otro negocio no ve el producto de Paula por UUID.
    select n.nombre_negocio into v_nombre
      from public.negocios n where n.slug = 'otras-ventas' limit 1;
    perform pg_temp.ok(v_nombre is not null, 'existe el negocio de prueba Otras Ventas');
    perform pg_temp.ok(
        public.catalogo_producto_publico(
            'otras-ventas', 'b0d00000-0000-4000-8000-000000000001') is null,
        'otro negocio no puede leer el producto por UUID (aislamiento)');

    -- La columna es invisible para authenticated sin RLS de negocio: la RPC
    -- pública es la única vía de lectura en el cliente, y no incluye el costo.
    select count(*) into v_c
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'productos'
       and column_name = 'precio_costo';
    perform pg_temp.ok(v_c = 1, 'precio_costo sigue existiendo (no se tocó)');
end;
$t$;

-- ============================================================================
-- CIERRE
-- ============================================================================
do $t$
begin
    raise notice 'TODO OK — Fase 41 (precio en cuotas) verificada: % aserciones',
        (select count(*) from pg_temp.f41_checks);
end;
$t$;
