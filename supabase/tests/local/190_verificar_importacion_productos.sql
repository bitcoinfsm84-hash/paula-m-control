-- ============================================================================
-- VERIFICACIÓN FASE 30 — IMPORTACIÓN MASIVA DE PRODUCTOS (ADMIN)
-- ============================================================================
-- Ejecutar con psql sobre una base con Fases 28 y 30 aplicadas.
-- Hace una inserción masiva de 2 productos y la revierte.
-- ============================================================================

begin;

do $t$
declare
    v_policy boolean;
    v_negocio uuid;
    v_insertados integer;
begin
    select exists (
        select 1 from pg_policies
         where schemaname = 'public'
           and tablename = 'productos'
           and policyname = 'mt_productos_insert_admin'
           and cmd = 'INSERT'
    ) into v_policy;

    if not v_policy then
        raise exception 'FALLA: falta mt_productos_insert_admin';
    end if;

    select n.id into v_negocio
      from public.negocios n
     where n.dueno_id = '11111111-1111-1111-1111-111111111111'
     order by n.creado_en
     limit 1;

    if v_negocio is null then
        raise exception 'FALLA: no hay negocio de prueba para el admin';
    end if;

    execute 'set local role authenticated';
    perform set_config(
        'request.jwt.claims',
        '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
        true
    );

    execute format($sql$
        insert into public.productos
            (id, user_id, negocio_id, nombre, categoria, precio_venta,
             precio_costo, stock_actual, imagen_url, activo)
        values
            (gen_random_uuid(), '11111111-1111-1111-1111-111111111111',
             %L, 'Importado A', 'General', 100, 50, 1, null, true),
            (gen_random_uuid(), '11111111-1111-1111-1111-111111111111',
             %L, 'Importado B', 'General', 200, 100, 2, null, true)
    $sql$, v_negocio, v_negocio);

    execute format(
        'select count(*) from public.productos where negocio_id = %L and nombre like ''Importado %%''',
        v_negocio
    ) into v_insertados;

    if v_insertados <> 2 then
        raise exception 'FALLA: se esperaban 2 productos importados, hay %', v_insertados;
    end if;

    execute 'reset role';
    raise notice 'TODO OK — inserción masiva de 2 productos permitida para el admin del negocio.';
end;
$t$;

rollback;
