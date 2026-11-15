-- ============================================================================
-- 120_slugs_productos.sql — VERIFICACIÓN REAL DE LA FASE 13
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Base: Fases 1, 2.1, 3, 4, 5, 6, 9, 10 (consolidada) y 12 aplicadas +
--       `supabase/sql/fase13-slugs-productos.sql` corrido dos veces.
--
-- Todo corre en una transacción que termina en ROLLBACK: las fixtures de
-- productos no quedan en la base. Cubre:
--   * columnas/índice/trigger/grants y slugify estricto.
--   * trigger: auto, manual normalizado, sufijo por negocio, mismo slug en otro
--     negocio permitido, fallback 'producto', update conserva la URL,
--     cambio de nombre no rompe.
--   * backfill determinístico con sufijos -2/-3 (trigger deshabilitado para
--     simular filas legadas con slug NULL) e idempotencia.
--   * RPC: catálogo con slug y variantes (10 claves), ficha por UUID y NUEVA por slug;
--     visibilidad (stock>0/activo/negocio), null para inexistente/ajeno.
-- ============================================================================

begin;

set client_min_messages = notice;

create table pg_temp.mt_checks (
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
    insert into pg_temp.mt_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

-- ============================================================================
-- 1. ESTRUCTURA, SLUGIFY Y BACKFILL DEL SEED
-- ============================================================================
do $t$
declare
    v_c          bigint;
    v_comentario text;
    v_idx        bigint;
    v_trig       bigint;
    v_ret        text;
    v_sec        boolean;
    v_conf       text;
begin
    raise notice '--- 1. Estructura, slugify y backfill ---';

    -- Columna slug text nullable + comentario.
    select count(*) into v_c
      from information_schema.columns
     where table_schema = 'public' and table_name = 'productos'
       and column_name = 'slug' and data_type = 'text' and is_nullable = 'YES';
    perform pg_temp.ok(v_c = 1, 'productos.slug existe como text nullable');

    select col_description('public.productos'::regclass, a.attnum)
      into v_comentario
      from pg_attribute a
     where a.attrelid = 'public.productos'::regclass and a.attname = 'slug';
    perform pg_temp.ok(v_comentario is not null and position('slug' in lower(v_comentario)) > 0,
        'productos.slug tiene comentario de columna');

    -- Índice único por negocio, case-insensitive y parcial.
    select count(*) into v_idx
      from pg_indexes
     where schemaname = 'public' and tablename = 'productos'
       and indexname = 'idx_productos_slug_negocio'
       and indexdef like '%UNIQUE%'
       and indexdef like '%lower(slug)%'
       and indexdef like '%WHERE%';
    perform pg_temp.ok(v_idx = 1,
        'existe idx_productos_slug_negocio (único, lower(slug), parcial)');

    -- Trigger f13_producto_slug activo.
    select count(*) into v_trig
      from pg_trigger t
      join pg_class r on r.oid = t.tgrelid
     where r.relname = 'productos' and t.tgname = 'f13_producto_slug'
       and t.tgenabled = 'O';
    perform pg_temp.ok(v_trig = 1, 'existe y está activo el trigger f13_producto_slug');

    -- slugify estricto.
    perform pg_temp.ok(public.slugify('Paula M Control') = 'paula-m-control',
        'slugify: "Paula M Control" → paula-m-control');
    perform pg_temp.ok(public.slugify('áéíóúüñ ÁÉÍÓÚÜÑ') = 'aeiouun-aeiouun',
        'slugify: quita acentos (minúsculas y MAYÚSCULAS)');
    perform pg_temp.ok(public.slugify('Año 2026 / Otoño') = 'ano-2026-otono',
        'slugify: ñ y símbolos');
    perform pg_temp.ok(public.slugify('  Hola   Mundo  ') = 'hola-mundo',
        'slugify: colapsa espacios/guiones y recorta extremos');
    perform pg_temp.ok(public.slugify('  ---  ') = '',
        'slugify: texto sin letras/números → cadena vacía (el trigger decide)');
    perform pg_temp.ok(public.slugify(null) = '' and public.slugify('') = '',
        'slugify: NULL/vacío → cadena vacía');
    perform pg_temp.ok(public.slugify('Paula M Control') ~ '^[a-z0-9]+(-[a-z0-9]+)*$',
        'slugify: resultado URL-safe');
    perform pg_temp.ok(length(public.slugify(repeat('a', 80))) = 60,
        'slugify: recorta a 60 caracteres');

    -- Backfill: todos los productos del seed tienen slug, sin duplicados.
    select count(*) into v_c from public.productos
     where slug is null or btrim(slug) = '';
    perform pg_temp.ok(v_c = 0, 'backfill: 0 productos sin slug');

    select count(*) into v_c
      from (select negocio_id, lower(slug)
              from public.productos
             where slug is not null
             group by negocio_id, lower(slug)
            having count(*) > 1) d;
    perform pg_temp.ok(v_c = 0, 'backfill: 0 slugs duplicados por negocio');

    select count(*) into v_c from public.productos;
    perform pg_temp.ok(v_c = 4, 'el seed tiene 4 productos y todos quedaron con slug');

    select count(*) into v_c from public.productos
     where slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$';
    perform pg_temp.ok(v_c = 0, 'todos los slugs del backfill son URL-safe');

    -- RPCs: existen, definer/search_path y grants anon+authenticated.
    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('catalogo_publico',
                         'catalogo_producto_publico',
                         'catalogo_producto_publico_por_slug');
    perform pg_temp.ok(v_c = 3, 'existen las 3 RPC de catálogo una sola vez');

    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('catalogo_publico',
                         'catalogo_producto_publico',
                         'catalogo_producto_publico_por_slug')
       and p.prosecdef
       and array_to_string(p.proconfig, '|') like '%search_path=public, pg_temp%';
    perform pg_temp.ok(v_c = 3,
        'las 3 RPC son SECURITY DEFINER con search_path fijo');

    select pg_get_function_result(p.oid), p.prosecdef
      into v_ret, v_sec
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'catalogo_producto_publico_por_slug';
    perform pg_temp.ok(v_ret = 'jsonb' and v_sec,
        'la nueva RPC devuelve jsonb y es SECURITY DEFINER');

    perform pg_temp.ok(
        has_function_privilege('anon', 'public.catalogo_publico(text)', 'execute')
        and has_function_privilege('anon', 'public.catalogo_producto_publico(text, uuid)', 'execute')
        and has_function_privilege('anon', 'public.catalogo_producto_publico_por_slug(text, text)', 'execute'),
        'anon puede ejecutar las 3 RPC de catálogo');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.f13_backfill_slugs()', 'execute')
        and not has_function_privilege('anon', 'public.f13_producto_slug()', 'execute'),
        'los helpers internos de Fase 13 están revocados de anon');
end;
$t$;

-- ============================================================================
-- 2. TRIGGER: AUTO, MANUAL, SUFIJO POR NEGOCIO, UPDATE CONSERVA URL
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_nego_otra  uuid;
    v_slug_a     text;
    v_slug_b     text;
    v_slug_c     text;
    v_slug_d     text;
    v_slug_e     text;
    v_slug_f     text;
    v_slug_g     text;
    v_slug_post  text;
    v_slug_cambio text;
begin
    raise notice '--- 2. Comportamiento del trigger ---';

    select id into v_nego_paula
      from public.negocios where slug = 'paula-m-control' order by creado_en limit 1;
    select id into v_nego_otra
      from public.negocios where slug = 'otras-ventas' order by creado_en limit 1;

    -- 2.1 Auto desde el nombre.
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo)
    values
        ('f1300000-0000-4000-8000-000000000001',
         '11111111-1111-1111-1111-111111111111', v_nego_paula,
         'Heladera No Frost', 'Test', 100, 200, 5, true)
    returning slug into v_slug_a;

    -- 2.2 Mismo nombre en el mismo negocio → sufijo -2.
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo)
    values
        ('f1300000-0000-4000-8000-000000000002',
         '11111111-1111-1111-1111-111111111111', v_nego_paula,
         'Heladera No Frost', 'Test', 100, 200, 5, true)
    returning slug into v_slug_b;

    -- 2.3 Slug manual con mayúsculas/símbolos → normalizado.
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo, slug)
    values
        ('f1300000-0000-4000-8000-000000000003',
         '11111111-1111-1111-1111-111111111111', v_nego_paula,
         'Ofertas', 'Test', 100, 200, 5, true, '  Oferta  Especial!! ')
    returning slug into v_slug_c;

    -- 2.4 Mismo slug manual en el mismo negocio → -2.
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo, slug)
    values
        ('f1300000-0000-4000-8000-000000000004',
         '11111111-1111-1111-1111-111111111111', v_nego_paula,
         'Otras ofertas', 'Test', 100, 200, 5, true, 'oferta-especial')
    returning slug into v_slug_d;

    -- 2.5 Mismo slug en OTRO negocio → permitido sin sufijo.
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo, slug)
    values
        ('f1300000-0000-4000-8000-000000000005',
         '55555555-5555-5555-5555-555555555555', v_nego_otra,
         'Producto Oferta Otro', 'Test', 100, 200, 3, true, 'oferta-especial')
    returning slug into v_slug_e;

    -- 2.6 Nombre sin letras/números → fallback 'producto'.
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo)
    values
        ('f1300000-0000-4000-8000-000000000006',
         '11111111-1111-1111-1111-111111111111', v_nego_paula,
         '!!!', 'Test', 100, 200, 5, true)
    returning slug into v_slug_f;

    -- 2.7 Producto inactivo con slug (para visibilidad de RPC).
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo, slug)
    values
        ('f1300000-0000-4000-8000-000000000009',
         '11111111-1111-1111-1111-111111111111', v_nego_paula,
         'Inactivo Slug', 'Test', 100, 200, 5, false, 'inactivo-slug')
    returning slug into v_slug_post;

    -- 2.8 Update de nombre SIN tocar slug → conserva la URL.
    update public.productos
       set nombre = 'Heladera No Frost XL'
     where id = 'f1300000-0000-4000-8000-000000000001';
    select slug into v_slug_post
      from public.productos where id = 'f1300000-0000-4000-8000-000000000001';

    -- 2.9 Cambio de slug manual → normaliza.
    update public.productos
       set slug = 'Manual Nuevo!!'
     where id = 'f1300000-0000-4000-8000-000000000003';
    select slug into v_slug_cambio
      from public.productos where id = 'f1300000-0000-4000-8000-000000000003';

    -- 2.10 Slug manual que colisiona con el anterior → -2.
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo, slug)
    values
        ('f1300000-0000-4000-8000-000000000007',
         '11111111-1111-1111-1111-111111111111', v_nego_paula,
         'Manual repetido', 'Test', 100, 200, 5, true, 'manual-nuevo')
    returning slug into v_slug_g;

    perform pg_temp.ok(v_slug_a = 'heladera-no-frost',
        'insert sin slug: se genera desde el nombre');
    perform pg_temp.ok(v_slug_b = 'heladera-no-frost-2',
        'duplicado en el mismo negocio → sufijo -2');
    perform pg_temp.ok(v_slug_c = 'oferta-especial',
        'slug manual se normaliza (mayúsculas/símbolos)');
    perform pg_temp.ok(v_slug_d = 'oferta-especial-2',
        'slug manual duplicado en el mismo negocio → -2');
    perform pg_temp.ok(v_slug_e = 'oferta-especial',
        'el mismo slug en OTRO negocio se permite sin sufijo');
    perform pg_temp.ok(v_slug_f = 'producto',
        'nombre sin letras/números → fallback producto');
    perform pg_temp.ok(v_slug_post = 'heladera-no-frost',
        'update de nombre SIN slug conserva la URL');
    perform pg_temp.ok(v_slug_cambio = 'manual-nuevo',
        'update con slug nuevo lo normaliza');
    perform pg_temp.ok(v_slug_g = 'manual-nuevo-2',
        'slug manual que colisiona en el negocio → -2');
    perform pg_temp.ok(v_slug_post <> v_slug_cambio
                       and v_slug_a <> v_slug_b,
        'los slugs son distintos entre filas del mismo negocio');
end;
$t$;

-- ============================================================================
-- 3. BACKFILL DETERMINÍSTICO CON TRIGGER DESHABILITADO (filas legadas)
-- ============================================================================
do $t$
declare
    v_back   bigint;
    v_back2  bigint;
    v_s1     text;
    v_s2     text;
    v_s3     text;
    v_c      bigint;
begin
    raise notice '--- 3. Backfill determinístico ---';

    -- Simula filas viejas con slug NULL (el trigger las generaría al insertar).
    alter table public.productos disable trigger f13_producto_slug;

    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo, slug, created_at)
    values
        ('f1300000-0000-4000-8000-000000000011',
         '11111111-1111-1111-1111-111111111111',
         (select id from public.negocios where slug = 'paula-m-control' limit 1),
         'Ventilador Duplicado', 'Test', 100, 200, 5, true, null,
         '2026-01-01 00:00:00+00'),
        ('f1300000-0000-4000-8000-000000000012',
         '11111111-1111-1111-1111-111111111111',
         (select id from public.negocios where slug = 'paula-m-control' limit 1),
         'Ventilador Duplicado', 'Test', 100, 200, 5, true, null,
         '2026-01-02 00:00:00+00'),
        ('f1300000-0000-4000-8000-000000000013',
         '11111111-1111-1111-1111-111111111111',
         (select id from public.negocios where slug = 'paula-m-control' limit 1),
         'Ventilador Duplicado', 'Test', 100, 200, 5, true, null,
         '2026-01-03 00:00:00+00');

    alter table public.productos enable trigger f13_producto_slug;

    -- El helper completa los slugs determinísticamente.
    v_back := public.f13_backfill_slugs();

    select slug into v_s1 from public.productos where id = 'f1300000-0000-4000-8000-000000000011';
    select slug into v_s2 from public.productos where id = 'f1300000-0000-4000-8000-000000000012';
    select slug into v_s3 from public.productos where id = 'f1300000-0000-4000-8000-000000000013';

    v_back2 := public.f13_backfill_slugs();

    perform pg_temp.ok(v_back = 3, 'el backfill completó exactamente 3 filas legadas');
    perform pg_temp.ok(v_s1 = 'ventilador-duplicado'
                       and v_s2 = 'ventilador-duplicado-2'
                       and v_s3 = 'ventilador-duplicado-3',
        'backfill determinístico: -2 y -3 por orden created_at/id');
    perform pg_temp.ok(v_back2 = 0, 'el backfill es idempotente (2ª corrida 0 filas)');

    select count(*) into v_c from public.productos
     where slug is null or btrim(slug) = '';
    perform pg_temp.ok(v_c = 0, 'después del backfill no queda ningún slug vacío');
end;
$t$;

-- ============================================================================
-- 4. RPC PÚBLICAS CON SLUG (anon)
-- ============================================================================
do $t$
declare
    v_cat       jsonb;
    v_det       jsonb;
    v_por       jsonb;
    v_prod      jsonb;
    v_c         bigint;
    v_txt       text;
begin
    raise notice '--- 4. RPC públicas con slug ---';

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);

    execute format('select public.catalogo_publico(%L)', 'paula-m-control') into v_cat;
    execute format('select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', 'f1300000-0000-4000-8000-000000000001') into v_det;
    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'paula-m-control', '  HELADERA-NO-FROST  ') into v_por;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_cat is not null, 'catalogo_publico sigue funcionando');
    select count(*) into v_c from jsonb_object_keys(v_cat->'negocio');
    perform pg_temp.ok(v_c = 6, 'el objeto negocio mantiene sus 6 claves');

    -- Cada producto del catálogo tiene 10 claves (agrega slug y variantes).
    select count(*) into v_c
      from jsonb_array_elements(v_cat->'productos') p
     where (select count(*) from jsonb_object_keys(p)) <> 10;
    perform pg_temp.ok(v_c = 0, 'cada producto del catálogo tiene 10 claves');

    select count(*) into v_c
      from jsonb_array_elements(v_cat->'productos') p,
           jsonb_object_keys(p) k
     where k not in ('id', 'nombre', 'categoria', 'descripcion',
                     'precio_venta', 'stock_actual', 'imagen_url',
                     'codigo', 'slug', 'variantes');
    perform pg_temp.ok(v_c = 0, 'el producto no expone claves extra/privadas');

    select x into v_prod
      from jsonb_array_elements(v_cat->'productos') x
     where (x->>'id')::uuid = 'f1300000-0000-4000-8000-000000000001';
    perform pg_temp.ok(v_prod is not null and v_prod->>'slug' = 'heladera-no-frost',
        'catalogo_publico devuelve el slug del producto');

    -- Todos los productos visibles traen slug no nulo.
    select count(*) into v_c
      from jsonb_array_elements(v_cat->'productos') p
     where p->'slug' = 'null'::jsonb or btrim(p->>'slug') = '';
    perform pg_temp.ok(v_c = 0, 'ningún producto visible del catálogo tiene slug nulo');

    v_txt := v_cat::text;
    perform pg_temp.ok(position('pin_contabilidad' in v_txt) = 0
                       and position('user_id' in v_txt) = 0
                       and position('precio_costo' in v_txt) = 0,
        'el catálogo no expone pin_contabilidad/user_id/costos');

    -- Ficha por UUID (compatibilidad) también con slug.
    perform pg_temp.ok(v_det is not null, 'la ficha por UUID sigue funcionando');
    perform pg_temp.ok(v_det->'producto'->>'slug' = 'heladera-no-frost',
        'catalogo_producto_publico (UUID) devuelve slug');
    select count(*) into v_c from jsonb_object_keys(v_det->'producto');
    perform pg_temp.ok(v_c = 10, 'la ficha por UUID tiene 10 claves');

    -- NUEVA ficha por slug del producto (case-insensitive + trim).
    perform pg_temp.ok(v_por is not null, 'la ficha por slug encuentra el producto');
    perform pg_temp.ok(v_por->'producto'->>'id' = 'f1300000-0000-4000-8000-000000000001',
        'la ficha por slug devuelve el producto correcto');
    perform pg_temp.ok(v_por->'producto'->>'slug' = 'heladera-no-frost',
        'la ficha por slug devuelve su slug');
    select count(*) into v_c from jsonb_object_keys(v_por->'producto');
    perform pg_temp.ok(v_c = 10, 'la ficha por slug tiene 10 claves');
    perform pg_temp.ok(position('pin_contabilidad' in v_por::text) = 0
                       and position('user_id' in v_por::text) = 0,
        'la ficha por slug no expone datos privados');
    perform pg_temp.ok(v_por->'negocio' = v_det->'negocio',
        'la ficha por slug y la de UUID devuelven el mismo negocio');

    -- Visibilidad y límites de la búsqueda por slug.
    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'paula-m-control', 'manual-nuevo') into v_por;
    perform pg_temp.ok(v_por is not null
                       and v_por->'producto'->>'id' = 'f1300000-0000-4000-8000-000000000003',
        'la ficha por slug funciona con un slug manual normalizado');

    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'paula-m-control', 'oferta-especial') into v_por;
    perform pg_temp.ok(v_por is null,
        'un slug de OTRO negocio no se encuentra bajo el slug de Paula');

    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'otras-ventas', 'oferta-especial') into v_por;
    perform pg_temp.ok(v_por is not null
                       and v_por->'producto'->>'id' = 'f1300000-0000-4000-8000-000000000005',
        'el producto sí se encuentra bajo el slug de SU negocio');

    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'paula-m-control', 'inactivo-slug') into v_por;
    perform pg_temp.ok(v_por is null, 'producto inactivo → NULL por slug');

    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'paula-m-control', 'ventilador-de-pie') into v_por;
    perform pg_temp.ok(v_por is null, 'producto con stock 0 → NULL por slug');

    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'paula-m-control', 'slug-que-no-existe') into v_por;
    perform pg_temp.ok(v_por is null, 'slug inexistente → NULL');

    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'paula-m-control', '') into v_por;
    perform pg_temp.ok(v_por is null, 'slug de producto vacío → NULL');

    execute format('select public.catalogo_producto_publico_por_slug(%L, %L)',
        'negocio-que-no-existe', 'heladera-no-frost') into v_por;
    perform pg_temp.ok(v_por is null, 'slug de negocio inexistente → NULL');
end;
$t$;

-- ============================================================================
-- 5. RESUMEN Y ROLLBACK (no deja fixtures)
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.mt_checks;
    if v_total < 20 then
        raise exception 'Se ejecutaron solo % verificaciones; se esperaban al menos 20', v_total;
    end if;
    raise notice '============================================================';
    raise notice 'SLUGS DE PRODUCTOS (Fase 13): % verificaciones aprobadas', v_total;
    raise notice 'TODO OK';
    raise notice '============================================================';
end;
$t$;

select 'TODO OK — slugs de productos verificados (' ||
       (select count(*) from pg_temp.mt_checks) || ' aserciones)' as resultado;

rollback;
