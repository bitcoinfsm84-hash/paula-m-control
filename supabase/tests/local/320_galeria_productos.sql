-- ============================================================================
-- 320_galeria_productos.sql — VERIFICACIÓN REAL DE LA FASE 62
-- ============================================================================
-- SOLO PARA EL ENTORNO LOCAL DE PRUEBAS (.pgtest). No ejecutar en Supabase.
--
-- Requisitos: cadena hasta la Fase 61, más:
--   * supabase/sql/fase62-galeria-productos.sql   (dos veces)
--
-- Verifica:
--   * columna `imagenes` y constraint de máximo 10;
--   * las RPC públicas devuelven `imagenes`;
--   * un producto oculto no expone galería.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.f62_checks (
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
    insert into pg_temp.f62_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_col     bigint;
    v_negocio uuid;
    v_p       record;
    v_ficha   jsonb;
    v_lista   jsonb;
    v_imgs    jsonb := '["https://x/a.jpg","https://x/b.jpg"]'::jsonb;
    v_oculto  boolean;
begin
    raise notice '--- 1. Columna y galería pública ---';

    select count(*) into v_col
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'productos'
       and column_name = 'imagenes';
    perform pg_temp.ok(v_col = 1, 'existe la columna imagenes');

    select id into v_negocio from public.negocios where slug = 'paula-m-control';
    select id, slug, oculto, imagen_url, imagenes
      into v_p
      from public.productos
     where negocio_id = v_negocio
       and activo
       and stock_actual > 0
       and slug is not null
     order by created_at, id
     limit 1;

    update public.productos
       set imagenes = v_imgs,
           imagen_url = 'https://x/a.jpg'
     where id = v_p.id;

    select public.catalogo_producto_publico_por_slug('paula-m-control', v_p.slug)
      into v_ficha;
    perform pg_temp.ok(
        v_ficha->'producto'->'imagenes' = v_imgs,
        'la ficha pública devuelve la galería'
    );

    select public.catalogo_publico('paula-m-control') into v_lista;
    perform pg_temp.ok(
        exists (
            select 1
              from jsonb_array_elements(v_lista->'productos') pr
             where pr->>'id' = v_p.id::text
               and pr->'imagenes' = v_imgs
        ),
        'el catálogo público devuelve la galería'
    );

    -- Oculto: no se expone la ficha ni la galería.
    update public.productos set oculto = true, oculto_hasta = null where id = v_p.id;
    select public.catalogo_producto_publico_por_slug('paula-m-control', v_p.slug)
      into v_ficha;
    perform pg_temp.ok(v_ficha is null, 'un producto oculto no expone galería');

    update public.productos
       set oculto = coalesce(v_p.oculto, false),
           oculto_hasta = null,
           imagen_url = v_p.imagen_url,
           imagenes = coalesce(v_p.imagenes, '[]'::jsonb)
     where id = v_p.id;

    -- Tope de 10: el constraint rechaza 11.
    begin
        update public.productos
           set imagenes = (
               select jsonb_agg('https://x/' || i || '.jpg')
                 from generate_series(1, 11) i
           )
         where id = v_p.id;
        perform pg_temp.ok(false, 'el constraint de 10 fotos debería fallar');
    exception when check_violation then
        perform pg_temp.ok(true, 'el constraint rechaza más de 10 fotos');
    end;
end;
$t$;

do $t$
declare
    v_total bigint;
begin
    select count(*) into v_total from pg_temp.f62_checks;
    raise notice '';
    raise notice '============================================================';
    raise notice 'GALERÍA DE PRODUCTOS (FASE 62): % verificaciones, TODO OK', v_total;
    raise notice '============================================================';
end;
$t$;
