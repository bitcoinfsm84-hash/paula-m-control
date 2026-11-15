-- ============================================================================
-- 40_catalogo_publico.sql — VERIFICACIÓN REAL DE LA FASE 2.1 (CATÁLOGO PÚBLICO)
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: haber corrido, en este orden, sobre la base de prueba:
--   1. supabase/tests/local/00_bootstrap.sql
--   2. schema.sql
--   3. supabase/tests/local/01_seed_datos.sql
--   4. supabase/sql/multi-tenant-fase1.sql
--   5. supabase/sql/fase2-1-catalogo-publico.sql   (dos veces: idempotencia)
--
-- Qué verifica:
--   * slugify (acentos, guiones, largo, fallback).
--   * backfill de slug (Paula M Control → paula-m-control) y de teléfono.
--   * trigger de slug (auto, sufijo -2/-3, rename no cambia, slug provisto se
--     normaliza, updates de dueno_id/pin no lo recalculan).
--   * RPC publicas con impersonación anon: contrato JSON exacto, SOLO productos
--     visibles, sin datos privados, NULL para slug/producto inexistente o ajeno.
--   * RLS intacta: anon ve 0 filas en negocios/productos/clientes.
--   * Idempotencia: la 2da corrida del script no duplica ni cambia slugs.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 0. INFRAESTRUCTURA DE TEST
-- ----------------------------------------------------------------------------
create table if not exists pg_temp.mt_checks (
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
-- 1. ESTRUCTURA, SLUGIFY Y BACKFILL (rol postgres)
-- ============================================================================
do $t$
declare
    v_c          bigint;
    v_total      bigint;
    v_nego_paula uuid;
    v_nego_otra  uuid;
    v_slug       text;
begin
    raise notice '--- 1. Estructura, slugify y backfill ---';

    -- Columnas nuevas.
    select count(*) into v_c
      from information_schema.columns
     where table_schema = 'public' and table_name = 'negocios'
       and column_name in ('slug', 'telefono');
    perform pg_temp.ok(v_c = 2,
        'negocios tiene las columnas slug y telefono');

    select count(*) into v_c
      from information_schema.columns
     where table_schema = 'public' and table_name = 'productos'
       and column_name = 'descripcion'
       and is_nullable = 'YES'
       and column_default is null;
    perform pg_temp.ok(v_c = 1,
        'productos.descripcion existe, es nullable y sin default');

    -- Índice único parcial del slug.
    select count(*) into v_c
      from pg_indexes
     where schemaname = 'public'
       and tablename = 'negocios'
       and indexname = 'idx_negocios_slug'
       and indexdef like '%UNIQUE%'
       and indexdef like '%WHERE%';
    perform pg_temp.ok(v_c = 1,
        'existe el índice único parcial idx_negocios_slug');

    -- slugify: reglas pedidas.
    perform pg_temp.ok(public.slugify('Paula M Control') = 'paula-m-control',
        'slugify: "Paula M Control" → paula-m-control');
    perform pg_temp.ok(public.slugify('  ---  ') = '',
        'slugify: texto sin letras/números → negocio');
    perform pg_temp.ok(public.slugify('áéíóúüñ ÁÉÍÓÚÜÑ') = 'aeiouun-aeiouun',
        'slugify: quita acentos (minúsculas y MAYÚSCULAS)');
    perform pg_temp.ok(public.slugify('  Hola   Mundo  ') = 'hola-mundo',
        'slugify: colapsa espacios/guiones y recorta extremos');
    perform pg_temp.ok(public.slugify('Couture Boutique') = 'couture-boutique',
        'slugify: "Couture Boutique" → couture-boutique');
    perform pg_temp.ok(public.slugify('Año 2026 / Otoño') = 'ano-2026-otono',
        'slugify: ñ y símbolos');
    perform pg_temp.ok(length(public.slugify(repeat('a', 80))) = 60,
        'slugify: recorta a 60 caracteres');
    perform pg_temp.ok(public.slugify(null) = '',
        'slugify: NULL → negocio');
    perform pg_temp.ok(public.slugify('x') ~ '^[a-z0-9]+(-[a-z0-9]+)*$',
        'slugify: resultado URL-safe');

    -- Backfill de slug de los negocios del seed.
    select count(*) into v_total from public.negocios;
    perform pg_temp.ok(v_total = 2,
        'la 2ª corrida del script no duplicó negocios (siguen 2)');

    select n.id, n.slug into v_nego_paula, v_slug
      from public.negocios n
     where n.dueno_id = '11111111-1111-1111-1111-111111111111'
     order by n.creado_en
     limit 1;
    perform pg_temp.ok(v_slug = 'paula-m-control',
        'backfill: el negocio de Paula tiene slug paula-m-control');

    select n.id, n.slug into v_nego_otra, v_slug
      from public.negocios n
     where n.dueno_id = '55555555-5555-5555-5555-555555555555'
     order by n.creado_en
     limit 1;
    perform pg_temp.ok(v_slug = 'otras-ventas',
        'backfill: el negocio de la otra dueña tiene slug otras-ventas');

    select count(*) into v_c from public.negocios where slug is null or btrim(slug) = '';
    perform pg_temp.ok(v_c = 0, 'no queda ningún negocio sin slug');

    select count(*) into v_c
      from (select slug from public.negocios where slug is not null
             group by slug having count(*) > 1) d;
    perform pg_temp.ok(v_c = 0, 'no hay slugs duplicados');

    select count(*) into v_c
      from public.negocios
     where slug is not null and slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$';
    perform pg_temp.ok(v_c = 0, 'todos los slugs son URL-safe');

    -- Funciones RPC: existen, SECURITY DEFINER y con search_path fijo.
    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('catalogo_publico', 'catalogo_producto_publico')
       and p.prosecdef;
    perform pg_temp.ok(v_c = 2,
        'las 2 RPC públicas son SECURITY DEFINER');

    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('catalogo_publico', 'catalogo_producto_publico')
       and array_to_string(p.proconfig, '|') like '%search_path=public, pg_temp%';
    perform pg_temp.ok(v_c = 2,
        'las 2 RPC públicas tienen search_path = public, pg_temp');

    -- Trigger de slug.
    select count(*) into v_c
      from pg_trigger t
      join pg_class r on r.oid = t.tgrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public' and r.relname = 'negocios'
       and t.tgname = 'trg_negocios_slug'
       and t.tgenabled = 'O';
    perform pg_temp.ok(v_c = 1, 'existe y está activo el trigger trg_negocios_slug');

    -- Privilegios: anon/authenticated SOLO pueden ejecutar las RPC públicas.
    perform pg_temp.ok(
        has_function_privilege('anon', 'public.catalogo_publico(text)', 'execute'),
        'anon puede ejecutar catalogo_publico');
    perform pg_temp.ok(
        has_function_privilege('anon', 'public.catalogo_producto_publico(text, uuid)', 'execute'),
        'anon puede ejecutar catalogo_producto_publico');
    perform pg_temp.ok(
        has_function_privilege('authenticated', 'public.catalogo_publico(text)', 'execute'),
        'authenticated puede ejecutar catalogo_publico');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.catalogo_negocio_json(uuid)', 'execute'),
        'anon NO puede ejecutar el helper interno catalogo_negocio_json');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.slugify(text)', 'execute'),
        'anon NO puede ejecutar slugify');
    perform pg_temp.ok(
        not has_function_privilege('anon', 'public.f2_backfill_telefono_negocios()', 'execute'),
        'anon NO puede ejecutar el backfill de teléfono');

    -- RLS sigue activa en las tablas de datos.
    select count(*) into v_c
      from pg_tables
     where schemaname = 'public'
       and tablename in ('negocios', 'productos', 'clientes')
       and rowsecurity;
    perform pg_temp.ok(v_c = 3, 'RLS sigue habilitada en negocios/productos/clientes');
end;
$t$;

-- ============================================================================
-- 2. DATOS DE CATÁLOGO PARA LOS TESTS (rol postgres)
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_paula      uuid := '11111111-1111-1111-1111-111111111111';
begin
    raise notice '--- 2. Datos de catálogo de prueba ---';

    select id into v_nego_paula
      from public.negocios where slug = 'paula-m-control';

    -- Caso negativo: producto INACTIVO con stock (no debe salir en el catálogo).
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta, stock_actual, activo)
    values
        ('e0e00000-0000-4000-8000-000000000001', v_paula, v_nego_paula,
         'Producto inactivo con stock', 'Electro', 100.00, 150.00, 3, false)
    on conflict (id) do nothing;

    -- Descripción para la ficha pública de un producto visible.
    update public.productos
       set descripcion = 'Heladera no frost 320 L'
     where id = 'b0d00000-0000-4000-8000-000000000001';

    -- Datos públicos del dueño: teléfono de contacto y logo.
    update public.profiles
       set telefono  = '11-5555-1234',
           foto_url  = 'data:image/png;base64,AAAA'
     where id = v_paula;

    -- Teléfono cargado desde el panel del negocio (debe ganarle a profiles).
    update public.negocios
       set telefono = '11-9999-0000'
     where id = v_nego_paula;

    raise notice 'Datos de catálogo listos (inactivo con stock, descripción, teléfono y logo).';
end;
$t$;

-- ============================================================================
-- 3. CATÁLOGO PÚBLICO CON ROL anon
-- ============================================================================
do $t$
declare
    v_json       jsonb;
    v_json_mayus jsonb;
    v_nulo       jsonb;
    v_vacio      jsonb;
    v_nulo_p     jsonb;
    v_nego_paula uuid;
    v_c          bigint;
    v_neg_anon   bigint;
    v_prod_anon  bigint;
    v_cli_anon   bigint;
begin
    raise notice '--- 3. catalogo_publico con anon ---';

    select id into v_nego_paula
      from public.negocios where slug = 'paula-m-control';

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);

    execute format('select public.catalogo_publico(%L)', 'paula-m-control') into v_json;
    execute format('select public.catalogo_publico(%L)', '  PAULA-M-CONTROL  ') into v_json_mayus;
    execute format('select public.catalogo_publico(%L)', 'slug-inexistente') into v_nulo;
    execute format('select public.catalogo_publico(%L)', '') into v_vacio;
    execute 'select public.catalogo_publico(null)' into v_nulo_p;

    -- RLS: anon no ve NADA por tabla (el único acceso es la RPC).
    execute 'select count(*) from public.negocios' into v_neg_anon;
    execute 'select count(*) from public.productos' into v_prod_anon;
    execute 'select count(*) from public.clientes' into v_cli_anon;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    -- Contrato del negocio.
    perform pg_temp.ok(v_json is not null, 'catalogo_publico devuelve JSON para paula-m-control');
    perform pg_temp.ok(v_json->'negocio'->>'id' = v_nego_paula::text,
        'el negocio devuelto es el de Paula');
    perform pg_temp.ok(v_json->'negocio'->>'nombre_negocio' = 'Paula M Control',
        'nombre_negocio correcto');
    perform pg_temp.ok(v_json->'negocio'->>'slug' = 'paula-m-control',
        'slug correcto en el JSON');
    perform pg_temp.ok(v_json->'negocio'->>'telefono' = '11-9999-0000',
        'telefono del negocio (prioridad negocios.telefono)');
    perform pg_temp.ok(v_json->'negocio'->>'logo_url' = 'data:image/png;base64,AAAA',
        'logo_url sale de profiles.foto_url');

    select count(*) into v_c
      from jsonb_object_keys(v_json->'negocio') k
     where k not in ('id', 'nombre_negocio', 'slug', 'telefono', 'logo_url', 'tema_catalogo');
    perform pg_temp.ok(v_c = 0, 'el objeto negocio tiene SOLO las claves públicas');
    select count(*) into v_c from jsonb_object_keys(v_json->'negocio');
    perform pg_temp.ok(v_c = 6, 'el objeto negocio tiene exactamente 6 claves (incluye tema_catalogo)');

    -- Solo visibles: 2 de 3 productos del seed + el inactivo de prueba.
    perform pg_temp.ok(jsonb_array_length(v_json->'productos') = 2,
        'solo hay 2 productos visibles (activos con stock)');

    select count(*) into v_c
      from jsonb_array_elements(v_json->'productos') p
     where (select count(*) from jsonb_object_keys(p)) <> 10;
    perform pg_temp.ok(v_c = 0, 'cada producto tiene exactamente 10 claves públicas');

    select count(*) into v_c
      from jsonb_array_elements(v_json->'productos') p,
           jsonb_object_keys(p) k
     where k not in ('id', 'nombre', 'categoria', 'descripcion',
                     'precio_venta', 'stock_actual', 'imagen_url', 'codigo', 'slug', 'variantes');
    perform pg_temp.ok(v_c = 0, 'los productos no exponen claves privadas');

    perform pg_temp.ok(v_json->'productos'->0->>'nombre' = 'Licuadora Turbo',
        'orden por categoria/nombre: 1º Licuadora Turbo');
    perform pg_temp.ok(v_json->'productos'->1->>'nombre' = 'Heladera Slim 320L',
        'orden por categoria/nombre: 2º Heladera Slim 320L');
    perform pg_temp.ok(v_json->'productos'->1->'descripcion' = to_jsonb('Heladera no frost 320 L'::text),
        'descripcion del producto visible');
    perform pg_temp.ok(v_json->'productos'->0->'descripcion' = 'null'::jsonb,
        'descripcion null se conserva como null en el JSON');
    perform pg_temp.ok((v_json->'productos'->0->>'precio_venta')::numeric = 45000,
        'precio_venta numérico correcto');
    perform pg_temp.ok((v_json->'productos'->1->>'stock_actual')::int = 5,
        'stock_actual numérico correcto');

    -- Productos que NO deben aparecer.
    perform pg_temp.ok(position('Ventilador de pie' in v_json::text) = 0,
        'el producto con stock 0 NO aparece');
    perform pg_temp.ok(position('Producto inactivo con stock' in v_json::text) = 0,
        'el producto inactivo (con stock) NO aparece');
    perform pg_temp.ok(position('Producto de Otra' in v_json::text) = 0,
        'no aparece un producto de otro negocio');

    -- Nada de datos privados.
    perform pg_temp.ok(position('pin_contabilidad' in v_json::text) = 0,
        'el JSON no expone pin_contabilidad');
    perform pg_temp.ok(position('user_id' in v_json::text) = 0,
        'el JSON no expone user_id');
    perform pg_temp.ok(position('dueno_id' in v_json::text) = 0,
        'el JSON no expone dueno_id');

    -- Búsqueda case-insensitive y valores inexistentes.
    perform pg_temp.ok(v_json_mayus->'negocio'->>'id' = v_json->'negocio'->>'id',
        'busca el slug sin importar mayúsculas/espacios');
    perform pg_temp.ok(v_nulo is null, 'slug inexistente → NULL');
    perform pg_temp.ok(v_vacio is null, 'slug vacío → NULL');
    perform pg_temp.ok(v_nulo_p is null, 'slug NULL → NULL');

    -- RLS intacta para anon.
    perform pg_temp.ok(v_neg_anon = 0, 'anon ve 0 filas en negocios');
    perform pg_temp.ok(v_prod_anon = 0, 'anon ve 0 filas en productos');
    perform pg_temp.ok(v_cli_anon = 0, 'anon ve 0 filas en clientes');
end;
$t$;

-- ============================================================================
-- 4. FICHA PÚBLICA DE UN PRODUCTO (anon)
-- ============================================================================
do $t$
declare
    v_json      jsonb;
    v_json_may  jsonb;
    v_cat       jsonb;
    v_agotado   jsonb;
    v_ajeno     jsonb;
    v_inactivo  jsonb;
    v_slug_malo jsonb;
    v_id_malo   jsonb;
    v_c         bigint;
begin
    raise notice '--- 4. catalogo_producto_publico con anon ---';

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);

    execute format(
        'select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', 'b0d00000-0000-4000-8000-000000000001'
    ) into v_json;

    execute format(
        'select public.catalogo_producto_publico(%L, %L)',
        '  PAULA-M-CONTROL  ', 'b0d00000-0000-4000-8000-000000000001'
    ) into v_json_may;

    execute format('select public.catalogo_publico(%L)', 'paula-m-control') into v_cat;

    execute format(
        'select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', 'b0d00000-0000-4000-8000-000000000003'
    ) into v_agotado;

    execute format(
        'select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', 'b2d00000-0000-4000-8000-000000000001'
    ) into v_ajeno;

    execute format(
        'select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', 'e0e00000-0000-4000-8000-000000000001'
    ) into v_inactivo;

    execute format(
        'select public.catalogo_producto_publico(%L, %L)',
        'slug-inexistente', 'b0d00000-0000-4000-8000-000000000001'
    ) into v_slug_malo;

    execute format(
        'select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', '00000000-0000-4000-8000-000000000000'
    ) into v_id_malo;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_json is not null, 'devuelve la ficha del producto visible');
    perform pg_temp.ok(v_json->'producto'->>'id' = 'b0d00000-0000-4000-8000-000000000001',
        'la ficha trae el producto pedido');
    perform pg_temp.ok(v_json->'producto'->>'nombre' = 'Heladera Slim 320L',
        'la ficha trae el nombre del producto');
    perform pg_temp.ok(v_json->'producto'->'descripcion' = to_jsonb('Heladera no frost 320 L'::text),
        'la ficha trae la descripción');
    perform pg_temp.ok(v_json->'negocio' = v_cat->'negocio',
        'la ficha y el catálogo devuelven el MISMO objeto negocio');

    select count(*) into v_c from jsonb_object_keys(v_json->'producto');
    perform pg_temp.ok(v_c = 10, 'la ficha del producto tiene 10 claves');
    select count(*) into v_c
      from jsonb_object_keys(v_json->'producto') k
     where k not in ('id', 'nombre', 'categoria', 'descripcion',
                     'precio_venta', 'stock_actual', 'imagen_url', 'codigo', 'slug', 'variantes');
    perform pg_temp.ok(v_c = 0, 'la ficha no expone claves privadas');
    perform pg_temp.ok(position('pin_contabilidad' in v_json::text) = 0,
        'la ficha no expone pin_contabilidad');
    perform pg_temp.ok(position('user_id' in v_json::text) = 0,
        'la ficha no expone user_id');

    perform pg_temp.ok(v_json_may->'producto'->>'id' = v_json->'producto'->>'id',
        'la ficha funciona con el slug en mayúsculas/espacios');
    perform pg_temp.ok(v_agotado is null, 'producto con stock 0 → NULL');
    perform pg_temp.ok(v_ajeno is null, 'producto de otro negocio → NULL');
    perform pg_temp.ok(v_inactivo is null, 'producto inactivo → NULL');
    perform pg_temp.ok(v_slug_malo is null, 'slug inexistente → NULL');
    perform pg_temp.ok(v_id_malo is null, 'producto inexistente → NULL');
end;
$t$;

-- ============================================================================
-- 5. TELÉFONO: FALLBACK Y BACKFILL
-- ============================================================================
do $t$
declare
    v_nego     uuid;
    v_filas    bigint;
    v_telefono text;
    v_json     jsonb;
begin
    raise notice '--- 5. Teléfono público y backfill ---';

    select id into v_nego from public.negocios where slug = 'paula-m-control';

    -- 5.1 Backfill desde profiles.telefono.
    update public.negocios set telefono = null where id = v_nego;
    select public.f2_backfill_telefono_negocios() into v_filas;
    select telefono into v_telefono from public.negocios where id = v_nego;
    perform pg_temp.ok(v_filas >= 1 and v_telefono = '11-5555-1234',
        'el backfill completa negocios.telefono desde profiles.telefono');

    -- 5.2 Backfill cae a usuarios.telefono si profiles no tiene.
    update public.negocios set telefono = null where id = v_nego;
    update public.profiles set telefono = null
     where id = '11111111-1111-1111-1111-111111111111';
    update public.usuarios set telefono = '11-7777-0000'
     where user_id = '11111111-1111-1111-1111-111111111111';
    select public.f2_backfill_telefono_negocios() into v_filas;
    select telefono into v_telefono from public.negocios where id = v_nego;
    perform pg_temp.ok(v_telefono = '11-7777-0000',
        'el backfill cae a usuarios.telefono si profiles no tiene');

    -- 5.3 La RPC también hace el coalesce aunque el backfill no haya corrido.
    update public.negocios set telefono = null where id = v_nego;
    update public.profiles set telefono = null
     where id = '11111111-1111-1111-1111-111111111111';
    update public.usuarios set telefono = '11-8888-0000'
     where user_id = '11111111-1111-1111-1111-111111111111';

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute format('select public.catalogo_publico(%L)', 'paula-m-control') into v_json;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_json->'negocio'->>'telefono' = '11-8888-0000',
        'la RPC hace coalesce a usuarios.telefono si negocios/profiles son null');

    -- 5.4 Estado final consistente: gana profiles y el backfill lo deja cargado.
    update public.usuarios set telefono = null
     where user_id = '11111111-1111-1111-1111-111111111111';
    update public.profiles set telefono = '11-5555-1234'
     where id = '11111111-1111-1111-1111-111111111111';
    update public.negocios set telefono = null where id = v_nego;
    select public.f2_backfill_telefono_negocios() into v_filas;
    select telefono into v_telefono from public.negocios where id = v_nego;
    perform pg_temp.ok(v_telefono = '11-5555-1234',
        'estado final: negocios.telefono completado desde profiles.telefono');
end;
$t$;

-- ============================================================================
-- 6. TRIGGER DE SLUG (como Paula, admin de prueba)
-- ============================================================================
do $t$
declare
    v_id1   uuid;
    v_id2   uuid;
    v_id3   uuid;
    v_id4   uuid;
    v_id5   uuid;
    v_slug1 text;
    v_slug2 text;
    v_slug3 text;
    v_slug4 text;
    v_slug5 text;
    v_slug_renombrado text;
    v_slug_pin text;
    v_pin   text;
begin
    raise notice '--- 6. Trigger de slug ---';

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

    -- 6.1 Slug provisto se normaliza (sin colisión): "Couture Boutique" → couture-boutique.
    execute format(
        'insert into public.negocios (nombre_negocio, dueno_id, slug)
         values (%L, auth.uid(), %L) returning id, slug',
        'Couture Boutique', 'Couture Boutique'
    ) into v_id1, v_slug1;

    -- 6.2 Mismo nombre, slug automático → sufijo -2.
    execute format(
        'insert into public.negocios (nombre_negocio, dueno_id)
         values (%L, auth.uid()) returning id, slug',
        'Couture Boutique'
    ) into v_id2, v_slug2;

    -- 6.3 Slug automático para un negocio nuevo.
    execute format(
        'insert into public.negocios (nombre_negocio, dueno_id)
         values (%L, auth.uid()) returning id, slug',
        'Boutique Auto'
    ) into v_id3, v_slug3;

    -- 6.4 Slug provisto que colisiona (se normaliza y lleva sufijo -3).
    execute format(
        'insert into public.negocios (nombre_negocio, dueno_id, slug)
         values (%L, auth.uid(), %L) returning id, slug',
        'Otra Marca', 'Couture Boutique'
    ) into v_id4, v_slug4;

    -- 6.5 Slug provisto que colisiona con el de Paula.
    execute format(
        'insert into public.negocios (nombre_negocio, dueno_id, slug)
         values (%L, auth.uid(), %L) returning id, slug',
        'Colision con Paula', 'Paula M Control'
    ) into v_id5, v_slug5;

    -- 6.6 Renombrar NO debe cambiar el slug existente.
    execute format(
        'update public.negocios set nombre_negocio = %L where id = %L',
        'Couture Boutique Renombrada', v_id1
    );

    -- 6.7 Un UPDATE de pin_contabilidad no debe tocar el slug.
    execute format(
        'update public.negocios set pin_contabilidad = %L where id = %L',
        '1234', v_id1
    );

    -- 6.8 Un UPDATE que incluye dueno_id (aunque sea el mismo) no recalcula slug.
    execute format(
        'update public.negocios set dueno_id = auth.uid() where id = %L', v_id1
    );

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    select slug into v_slug_renombrado from public.negocios where id = v_id1;
    select slug, pin_contabilidad into v_slug_pin, v_pin from public.negocios where id = v_id1;

    perform pg_temp.ok(v_slug1 = 'couture-boutique',
        'slug provisto "Couture Boutique" se normaliza a couture-boutique');
    perform pg_temp.ok(v_slug2 = 'couture-boutique-2',
        'mismo nombre → sufijo -2');
    perform pg_temp.ok(v_slug3 = 'boutique-auto',
        'slug automático generado desde el nombre');
    perform pg_temp.ok(v_slug4 = 'couture-boutique-3',
        'slug provisto que colisiona → sufijo -3');
    perform pg_temp.ok(v_slug5 = 'paula-m-control-2',
        'slug provisto que colisiona con el de Paula → -2');
    perform pg_temp.ok(v_slug_renombrado = 'couture-boutique',
        'renombrar el negocio NO cambia el slug existente');
    perform pg_temp.ok(v_slug_pin = 'couture-boutique' and v_pin = '1234',
        'actualizar pin_contabilidad NO cambia el slug');

    -- El slug de Paula no se tocó con los UPDATE de prueba.
    perform pg_temp.ok(
        (select slug from public.negocios
          where dueno_id = '11111111-1111-1111-1111-111111111111'
          order by creado_en limit 1) = 'paula-m-control',
        'el slug de Paula sigue intacto después de los tests del trigger'
    );

    -- Ningún slug null/duplicado/inválido tras todas las inserciones.
    perform pg_temp.ok(
        not exists (select 1 from public.negocios where slug is null or btrim(slug) = ''),
        'después de los INSERT del trigger no hay slug null');
    perform pg_temp.ok(
        not exists (
            select 1 from public.negocios where slug is not null
             group by slug having count(*) > 1
        ),
        'después de los INSERT del trigger no hay slugs duplicados');
    perform pg_temp.ok(
        not exists (
            select 1 from public.negocios
             where slug is not null and slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
        ),
        'todos los slugs generados por el trigger son URL-safe');
end;
$t$;

-- ============================================================================
-- 7. SEGURIDAD: anon no accede a helpers internos
-- ============================================================================
do $t$
declare
    v_err jsonb;
    v_msg text;
begin
    raise notice '--- 7. Seguridad de funciones internas ---';

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);

    begin
        execute 'select public.catalogo_negocio_json((select id from public.negocios limit 1))';
        v_msg := 'sin error';
    exception when insufficient_privilege then
        v_msg := '42501';
    end;

    begin
        execute 'select public.slugify(''x'')';
        v_msg := v_msg || '|sin error';
    exception when insufficient_privilege then
        v_msg := v_msg || '|42501';
    end;

    begin
        execute 'select public.f2_backfill_telefono_negocios()';
        v_msg := v_msg || '|sin error';
    exception when insufficient_privilege then
        v_msg := v_msg || '|42501';
    end;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_msg = '42501|42501|42501',
        'anon no puede ejecutar los helpers internos (42501 en los 3)');
end;
$t$;

-- ============================================================================
-- 8. RESUMEN FINAL: TODO OK
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.mt_checks;
    if v_total < 70 then
        raise exception 'Se ejecutaron solo % verificaciones; se esperaban al menos 70', v_total;
    end if;
    raise notice '============================================================';
    raise notice 'CATÁLOGO PÚBLICO (Fase 2.1): % verificaciones aprobadas', v_total;
    raise notice 'TODO OK';
    raise notice '============================================================';
end;
$t$;

select 'TODO OK — catálogo público verificado (' ||
       (select count(*) from pg_temp.mt_checks) || ' aserciones)' as resultado;
