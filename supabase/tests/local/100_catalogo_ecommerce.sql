-- ============================================================================
-- 100_catalogo_ecommerce.sql — VERIFICACIÓN REAL DE LA FASE 10
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: haber corrido, en este orden, sobre la base fresca:
--   00_bootstrap → schema.sql → 01_seed_datos → multi-tenant-fase1 →
--   fase2-1-catalogo-publico → fase3-equipo-invitaciones →
--   fase4-suscripciones → fase5-identidad-negocio → fase6-invitaciones-link →
--   fase9-fixes-auditoria → fase10-catalogo-ecommerce (x2) → este archivo.
--
-- Verifica:
--   * columna `productos.codigo`, comentario e índice único por negocio
--     case-insensitive y parcial (NULL permitido).
--   * SKU duplicado en el mismo negocio falla (23505, 'ABC-1' vs 'abc-1');
--     el mismo código en otro negocio se permite.
--   * RPC públicas con `codigo` (9 claves por producto), sin exponer
--     pin_contabilidad/user_id/costos. Contrato anterior intacto (negocio 6 claves con tema).
--   * Storage: bucket 'productos' público, RLS y políticas SELECT/INSERT/
--     UPDATE/DELETE con la convención de path <negocio_id>/<archivo>;
--     admin y empleado activo escriben en SU negocio; revendedor y anon no.
--   * idempotencia de la 2ª corrida del script.
--
-- Falla ruidosamente con RAISE EXCEPTION y termina con "TODO OK".
-- ============================================================================

set client_min_messages = notice;

-- El script consolidado de producción no toca storage.objects (Supabase ya
-- tiene RLS). En el PostgreSQL pelado del harness la activamos para poder
-- verificar las políticas; es una preparación del test, no del script.
do $rls$
begin
    if to_regclass('storage.objects') is not null then
        execute 'alter table storage.objects enable row level security';
        -- En Supabase, anon ya tiene SELECT; en el PG pelado del harness
        -- hay que otorgarlo para probar la lectura pública del bucket.
        execute 'grant select on storage.objects to anon';
    end if;
end
$rls$;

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
-- 1. COLUMNA, ÍNDICE, RPC CON codigo Y STORAGE (estructura)
-- ============================================================================
do $t$
declare
    v_c          bigint;
    v_comentario text;
    v_estado     boolean;
begin
    raise notice '--- 1. Estructura: codigo, índice, RPC y storage ---';

    -- 1.1 Columna codigo text nullable + comentario.
    select count(*) into v_c
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'productos'
       and column_name = 'codigo'
       and data_type = 'text'
       and is_nullable = 'YES';
    perform pg_temp.ok(v_c = 1, 'productos.codigo existe como text nullable');

    select col_description('public.productos'::regclass, a.attnum)
      into v_comentario
      from pg_attribute a
     where a.attrelid = 'public.productos'::regclass
       and a.attname = 'codigo';
    perform pg_temp.ok(v_comentario is not null and position('SKU' in v_comentario) > 0,
        'productos.codigo tiene comentario de columna (SKU)');

    -- 1.2 Índice único por negocio (case-insensitive y parcial).
    select count(*) into v_c
      from pg_indexes
     where schemaname = 'public'
       and tablename = 'productos'
       and indexname = 'idx_productos_codigo_negocio'
       and indexdef like '%UNIQUE%'
       and indexdef like '%lower(codigo)%'
       and indexdef like '%WHERE%';
    perform pg_temp.ok(v_c = 1,
        'existe idx_productos_codigo_negocio (único, lower(codigo), parcial)');

    -- 1.3 Idempotencia: la 2ª corrida no duplicó el índice ni las funciones.
    select count(*) into v_c
      from pg_indexes
     where schemaname = 'public' and tablename = 'productos'
       and indexname = 'idx_productos_codigo_negocio';
    perform pg_temp.ok(v_c = 1, 'el índice no se duplicó con la 2ª corrida');

    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('catalogo_publico', 'catalogo_producto_publico');
    perform pg_temp.ok(v_c = 2, 'las 2 RPC de catálogo existen una sola vez');

    -- 1.4 Ambas RPC son SECURITY DEFINER, con search_path y contienen codigo.
    select count(*) into v_c
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('catalogo_publico', 'catalogo_producto_publico')
       and p.prosecdef
       and array_to_string(p.proconfig, '|') like '%search_path=public, pg_temp%'
       and pg_get_functiondef(p.oid) like '%codigo%';
    perform pg_temp.ok(v_c = 2,
        'las 2 RPC son SECURITY DEFINER, search_path fijo y devuelven codigo');

    perform pg_temp.ok(
        has_function_privilege('anon', 'public.catalogo_publico(text)', 'execute')
        and has_function_privilege('anon', 'public.catalogo_producto_publico(text, uuid)', 'execute'),
        'anon conserva el permiso de las RPC públicas');
    perform pg_temp.ok(
        has_function_privilege('authenticated', 'public.catalogo_publico(text)', 'execute')
        and has_function_privilege('authenticated', 'public.catalogo_producto_publico(text, uuid)', 'execute'),
        'authenticated conserva el permiso de las RPC públicas');

    -- 1.5 Seed intacto: las 4 filas viejas quedan con codigo NULL.
    select count(*) into v_c from public.productos where codigo is null;
    perform pg_temp.ok(v_c = 4, 'las 4 filas del seed quedaron con codigo NULL');
    select count(*) into v_c from public.productos where codigo is not null;
    perform pg_temp.ok(v_c = 0, 'no se inventaron códigos en el backfill');

    -- 1.6 Storage: bucket + RLS + 4 políticas (si el entorno tiene storage).
    if to_regclass('storage.objects') is not null then
        perform pg_temp.ok(
            exists (select 1 from storage.buckets where id = 'productos' and public = true),
            'existe el bucket productos y es público');

        select coalesce(relrowsecurity, false) into v_estado
          from pg_class where oid = 'storage.objects'::regclass;
        perform pg_temp.ok(v_estado, 'RLS habilitada en storage.objects');

        select count(*) into v_c
          from pg_policies
         where schemaname = 'storage' and tablename = 'objects'
           and policyname like 'f10_productos_%';
        perform pg_temp.ok(v_c = 4, 'hay 4 políticas f10_productos_* en storage.objects');

        perform pg_temp.ok(
            exists (select 1 from pg_policies where schemaname = 'storage'
                     and tablename = 'objects' and policyname like 'f10_productos_%'
                     and cmd = 'SELECT'),
            'storage: política SELECT pública del bucket productos');
        perform pg_temp.ok(
            exists (select 1 from pg_policies where schemaname = 'storage'
                     and tablename = 'objects' and policyname like 'f10_productos_%'
                     and cmd = 'INSERT'),
            'storage: política INSERT para admin/empleado');
        perform pg_temp.ok(
            exists (select 1 from pg_policies where schemaname = 'storage'
                     and tablename = 'objects' and policyname like 'f10_productos_%'
                     and cmd = 'UPDATE'),
            'storage: política UPDATE para admin/empleado');
        perform pg_temp.ok(
            exists (select 1 from pg_policies where schemaname = 'storage'
                     and tablename = 'objects' and policyname like 'f10_productos_%'
                     and cmd = 'DELETE'),
            'storage: política DELETE para admin/empleado');

        perform pg_temp.ok(
            to_regprocedure('public.f10_puede_escribir_foto(text)') is not null,
            'existe el helper f10_puede_escribir_foto');
        perform pg_temp.ok(
            not has_function_privilege('anon', 'public.f10_puede_escribir_foto(text)', 'execute'),
            'anon no puede ejecutar el helper de escritura de fotos');
    else
        perform pg_temp.ok(true,
            'storage no disponible en esta base: bucket/políticas omitidos (documentado)');
    end if;
end;
$t$;

-- ============================================================================
-- 2. SKU: ÚNICO POR NEGOCIO, CASE-INSENSITIVE
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_nego_otra  uuid;
    v_err        text;
    v_c          bigint;
begin
    raise notice '--- 2. SKU único por negocio ---';

    select id into v_nego_paula
      from public.negocios where slug = 'paula-m-control' order by creado_en limit 1;
    select id into v_nego_otra
      from public.negocios where slug = 'otras-ventas' order by creado_en limit 1;

    -- Producto visible con SKU en el negocio de Paula (para el catálogo).
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo, codigo)
    values
        ('e1e00000-0000-4000-8000-000000000001',
         '11111111-1111-1111-1111-111111111111', v_nego_paula,
         'Producto SKU', 'SKU', 500.00, 1000.00, 5, true, 'ABC-1')
    on conflict (id) do nothing;

    -- Mismo código (en minúsculas) en OTRO negocio: debe permitirse.
    insert into public.productos
        (id, user_id, negocio_id, nombre, categoria, precio_costo, precio_venta,
         stock_actual, activo, codigo)
    values
        ('e2e00000-0000-4000-8000-000000000001',
         '55555555-5555-5555-5555-555555555555', v_nego_otra,
         'Producto SKU de Otra', 'General', 100.00, 300.00, 3, true, 'abc-1')
    on conflict (id) do nothing;

    -- Duplicado en el MISMO negocio (case-insensitive) → 23505.
    v_err := null;
    begin
        insert into public.productos
            (id, user_id, negocio_id, nombre, categoria, precio_venta, stock_actual, activo, codigo)
        values
            ('e1e00000-0000-4000-8000-000000000002',
             '11111111-1111-1111-1111-111111111111', v_nego_paula,
             'Duplicado', 'SKU', 100.00, 1, true, 'abc-1');
    exception when unique_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23505',
        'SKU duplicado en el mismo negocio falla (23505, case-insensitive)');

    v_err := null;
    begin
        insert into public.productos
            (id, user_id, negocio_id, nombre, categoria, precio_venta, stock_actual, activo, codigo)
        values
            ('e1e00000-0000-4000-8000-000000000003',
             '11111111-1111-1111-1111-111111111111', v_nego_paula,
             'Duplicado 2', 'SKU', 100.00, 1, true, 'ABC-1');
    exception when unique_violation then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    perform pg_temp.ok(v_err = '23505',
        'SKU duplicado exacto en el mismo negocio falla (23505)');

    select count(*) into v_c
      from public.productos
     where negocio_id = v_nego_paula and codigo = 'ABC-1';
    perform pg_temp.ok(v_c = 1, 'quedó UN solo producto con el SKU en el negocio de Paula');

    select count(*) into v_c
      from public.productos
     where negocio_id = v_nego_otra and codigo = 'abc-1';
    perform pg_temp.ok(v_c = 1,
        'el mismo SKU en otro negocio se permite (aislamiento por negocio)');

    select count(*) into v_c
      from public.productos
     where negocio_id = v_nego_paula and codigo is null;
    perform pg_temp.ok(v_c = 3, 'los productos sin SKU siguen permitidos (NULL)');
end;
$t$;

-- ============================================================================
-- 3. CATÁLOGO PÚBLICO CON codigo (anon)
-- ============================================================================
do $t$
declare
    v_cat       jsonb;
    v_det       jsonb;
    v_ajeno     jsonb;
    v_seed_det  jsonb;
    v_prod      jsonb;
    v_nego      jsonb;
    v_c         bigint;
    v_txt       text;
begin
    raise notice '--- 3. catalogo_publico / catalogo_producto_publico con codigo ---';

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);

    execute format('select public.catalogo_publico(%L)', 'paula-m-control') into v_cat;
    execute format('select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', 'e1e00000-0000-4000-8000-000000000001') into v_det;
    execute format('select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', 'e2e00000-0000-4000-8000-000000000001') into v_ajeno;
    execute format('select public.catalogo_producto_publico(%L, %L)',
        'paula-m-control', 'b0d00000-0000-4000-8000-000000000002') into v_seed_det;

    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_cat is not null, 'el catálogo público de Paula sigue funcionando');
    perform pg_temp.ok(v_cat->'negocio'->>'slug' = 'paula-m-control',
        'el negocio mantiene su contrato (slug)');
    select count(*) into v_c from jsonb_object_keys(v_cat->'negocio');
    perform pg_temp.ok(v_c = 6, 'el objeto negocio mantiene sus 6 claves (incluye tema_catalogo)');

    -- El producto de prueba aparece con su código; hay 3 visibles.
    perform pg_temp.ok(jsonb_array_length(v_cat->'productos') = 3,
        'catalogo_publico lista los 3 productos visibles (incluye el SKU)');
    perform pg_temp.ok(v_cat->'productos'->0->>'nombre' = 'Licuadora Turbo',
        'se mantiene el orden por categoria/nombre (1º Licuadora)');
    perform pg_temp.ok(v_cat->'productos'->1->>'nombre' = 'Heladera Slim 320L',
        'se mantiene el orden por categoria/nombre (2º Heladera)');
    perform pg_temp.ok(v_cat->'productos'->2->>'nombre' = 'Producto SKU',
        'el producto con SKU aparece tercero (categoría SKU)');

    v_prod := v_cat->'productos'->2;
    perform pg_temp.ok(v_prod->>'id' = 'e1e00000-0000-4000-8000-000000000001',
        'el producto del test tiene su id');
    perform pg_temp.ok(v_prod->>'codigo' = 'ABC-1',
        'catalogo_publico devuelve el codigo del producto');
    perform pg_temp.ok(v_cat->'productos'->1->'codigo' = 'null'::jsonb,
        'los productos sin SKU devuelven codigo null (clave presente)');

    -- Cada producto tiene 10 claves: las 9 anteriores + variantes.
    select count(*) into v_c
      from jsonb_array_elements(v_cat->'productos') p
     where (select count(*) from jsonb_object_keys(p)) <> 10;
    perform pg_temp.ok(v_c = 0, 'cada producto del catálogo tiene 10 claves');

    select count(*) into v_c
      from jsonb_array_elements(v_cat->'productos') p,
           jsonb_object_keys(p) k
     where k not in ('id', 'nombre', 'categoria', 'descripcion',
                     'precio_venta', 'stock_actual', 'imagen_url', 'codigo', 'slug', 'variantes');
    perform pg_temp.ok(v_c = 0, 'los productos no exponen claves extra/privadas');

    v_txt := v_cat::text;
    perform pg_temp.ok(position('pin_contabilidad' in v_txt) = 0,
        'el catálogo no expone pin_contabilidad');
    perform pg_temp.ok(position('user_id' in v_txt) = 0,
        'el catálogo no expone user_id');
    perform pg_temp.ok(position('precio_costo' in v_txt) = 0,
        'el catálogo no expone costos');

    -- Ficha puntual con codigo y contrato intacto.
    perform pg_temp.ok(v_det is not null, 'la ficha del producto con SKU existe');
    perform pg_temp.ok(v_det->'producto'->>'codigo' = 'ABC-1',
        'catalogo_producto_publico devuelve el codigo');
    select count(*) into v_c from jsonb_object_keys(v_det->'producto');
    perform pg_temp.ok(v_c = 10, 'la ficha del producto tiene 10 claves');
    perform pg_temp.ok(v_det->'negocio' = v_cat->'negocio',
        'la ficha devuelve el mismo objeto negocio que el catálogo');
    perform pg_temp.ok(position('pin_contabilidad' in v_det::text) = 0
                       and position('user_id' in v_det::text) = 0,
        'la ficha no expone pin_contabilidad ni user_id');

    perform pg_temp.ok(v_ajeno is null,
        'un producto con el mismo SKU de otro negocio NO se ve por este slug');
    perform pg_temp.ok(v_seed_det is not null
                       and v_seed_det->'producto'->'codigo' = 'null'::jsonb,
        'la ficha de un producto del seed devuelve codigo null');
end;
$t$;

-- ============================================================================
-- 4. STORAGE: PATH <negocio_id>/<archivo> Y PERMISOS POR ROL
-- ============================================================================
do $t$
declare
    v_nego_paula uuid;
    v_nego_otra  uuid;
    v_path_admin text;
    v_path_emp   text;
    v_path_rev   text;
    v_path_otro  text;
    v_path_malo  text;
    v_id_admin   uuid;
    v_id_emp     uuid;
    v_filas      bigint;
    v_err        text;
    v_err_otro   text;
    v_err_malo   text;
    v_lectura_anon boolean;
    v_c          bigint;
begin
    raise notice '--- 4. Storage: permisos por rol y path ---';

    if to_regclass('storage.objects') is null then
        perform pg_temp.ok(true,
            'storage no disponible en esta base: prueba de uploads omitida (documentado)');
        return;
    end if;

    select id into v_nego_paula
      from public.negocios where slug = 'paula-m-control' order by creado_en limit 1;
    select id into v_nego_otra
      from public.negocios where slug = 'otras-ventas' order by creado_en limit 1;

    -- Fixtures: empleada y revendedora activas del negocio de Paula.
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (v_nego_paula, '22222222-2222-2222-2222-222222222222', 'empleado', true)
    on conflict (negocio_id, usuario_id) do nothing;
    insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
    values (v_nego_paula, '33333333-3333-3333-3333-333333333333', 'revendedor', true)
    on conflict (negocio_id, usuario_id) do nothing;

    v_path_admin := v_nego_paula::text || '/foto-admin.jpg';
    v_path_emp   := v_nego_paula::text || '/foto-emp.jpg';
    v_path_rev   := v_nego_paula::text || '/foto-rev.jpg';
    v_path_otro  := v_nego_otra::text  || '/foto-otro.jpg';
    v_path_malo  := 'no-es-uuid/foto.jpg';

    -- 4.1 Admin del negocio: INSERT + UPDATE + DELETE permitidos.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    execute format('insert into storage.objects (bucket_id, name, owner) values (%L, %L, auth.uid()) returning id',
        'productos', v_path_admin) into v_id_admin;
    execute format('update storage.objects set name = %L where id = %L',
        v_nego_paula::text || '/foto-admin-2.jpg', v_id_admin);
    get diagnostics v_filas = row_count;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_id_admin is not null,
        'el admin del negocio puede INSERTAR foto en productos/<su negocio>/');
    perform pg_temp.ok(v_filas = 1,
        'el admin puede ACTUALIZAR la foto dentro de su carpeta');

    -- 4.2 Empleado activo: puede escribir (INSERT + DELETE).
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute format('insert into storage.objects (bucket_id, name, owner) values (%L, %L, auth.uid()) returning id',
        'productos', v_path_emp) into v_id_emp;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
    execute format('delete from storage.objects where id = %L', v_id_emp);
    get diagnostics v_filas = row_count;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_id_emp is not null,
        'una empleada activa puede INSERTAR foto en la carpeta del negocio');
    perform pg_temp.ok(v_filas = 1,
        'una empleada activa puede BORRAR su foto dentro de la carpeta');

    -- 4.3 Revendedora: NO puede escribir.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
    v_err := null;
    begin
        execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
            'productos', v_path_rev);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_err = '42501',
        'una revendedora NO puede subir fotos (42501 de RLS)');

    -- 4.4 Admin no puede escribir en la carpeta de OTRO negocio.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
    v_err_otro := null;
    begin
        execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
            'productos', v_path_otro);
    exception when others then
        get stacked diagnostics v_err_otro = returned_sqlstate;
    end;

    -- 4.5 Path inválido (primer folder no UUID): no rompe, se rechaza.
    v_err_malo := null;
    begin
        execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
            'productos', v_path_malo);
    exception when others then
        get stacked diagnostics v_err_malo = returned_sqlstate;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_err_otro = '42501',
        'el admin no puede escribir en la carpeta de otro negocio (42501)');
    perform pg_temp.ok(v_err_malo = '42501',
        'un path con primer folder inválido se rechaza sin romper (42501)');

    -- 4.6 anon: sin permiso de escritura.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_err := null;
    begin
        execute format('insert into storage.objects (bucket_id, name) values (%L, %L)',
            'productos', v_path_admin);
    exception when others then
        get stacked diagnostics v_err = returned_sqlstate;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_err = '42501',
        'anon NO puede subir fotos (42501, sin permiso)');

    -- 4.7 Lectura pública del bucket: en Supabase anon tiene GRANT y la
    -- política SELECT pública funciona; en un PG pelado puede no tener GRANT.
    -- Se documenta el resultado del entorno sin romper el test.
    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    v_lectura_anon := false;
    begin
        execute 'select count(*) from storage.objects where bucket_id = ''productos''' into v_c;
        v_lectura_anon := true;
    exception when insufficient_privilege then
        v_lectura_anon := false;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.ok(v_lectura_anon,
        'anon puede leer storage.objects del bucket productos (grant + política pública)');

    -- 4.8 Limpieza de fixtures de storage (no toca archivos reales).
    delete from storage.objects
     where bucket_id = 'productos'
       and name in (v_path_admin, v_path_emp, v_path_rev,
                    v_path_otro, v_path_malo,
                    v_nego_paula::text || '/foto-admin-2.jpg');
end;
$t$;

-- ============================================================================
-- 5. RESUMEN FINAL: TODO OK
-- ============================================================================
do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.mt_checks;
    if v_total < 30 then
        raise exception 'Se ejecutaron solo % verificaciones; se esperaban al menos 30', v_total;
    end if;
    raise notice '============================================================';
    raise notice 'CATÁLOGO E-COMMERCE (Fase 10): % verificaciones aprobadas', v_total;
    raise notice 'TODO OK';
    raise notice '============================================================';
end;
$t$;

select 'TODO OK — catálogo e-commerce verificado (' ||
       (select count(*) from pg_temp.mt_checks) || ' aserciones)' as resultado;
